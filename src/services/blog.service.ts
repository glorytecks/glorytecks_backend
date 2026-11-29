import { blogRepo, authorRepo } from '../repositories';
import { IBlog } from '../interfaces/common';
import { CrudService } from './CrudService';
import { ApiError } from '../utils/ApiError';
import { uniqueSlug } from '../utils/slug';
import {
  estimateReadTime,
  normalizeBlocks,
  blocksToHtml,
  tableOfContents,
  collectFaq,
  Block,
} from '../utils/blocks';
import { CONTENT_STATUS, ContentStatus } from '../constants';
import { strayTrailingNumber } from '../utils/blogTitle';
import { blogsTable } from '../db/schema';
import { day, firstPublishDates, todayInIndia } from '../lib/blogDates';

/**
 * Whether `written_date` exists to keep a draft's writing day (migration
 * 20261127000000_blog_written_date). The column's entry in the blogs TableDef
 * is the switch: until it is there, `writtenDate` never reaches the database
 * (apiToRow writes TableDef columns only), so a first publish must not move
 * `date` either, or the writing day would be lost. See lib/blogDates.ts.
 */
const KEEPS_WRITTEN_DATE = 'writtenDate' in blogsTable.columns;

/** Reject a title that gained a stray trailing number (utils/blogTitle.ts). */
function assertTitleMatchesSlug(title: string, slug: string): void {
  const stray = strayTrailingNumber(title, slug);
  if (stray) {
    throw ApiError.badRequest(
      `Title ends with "${stray}", which is not in the URL slug "${slug}". Remove it, or rephrase the title (for example "Top ${stray} …").`,
    );
  }
}

/** Matches a UUID in any version — the identifier format after the migration. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Derived blog fields.
 *
 * Mongoose recomputed html/toc/faqs in a `pre('save')` hook whenever `content`
 * changed. PostgreSQL has no equivalent per-document hook and putting the block
 * renderer in a database function would fork the implementation away from
 * `utils/blocks.ts`, which must stay byte-identical to the public website's
 * renderer. So the same logic runs here, in the one service that writes blogs,
 * and produces exactly the same html/toc/faqs values as before.
 */
export function deriveContentFields(content: Block[]): {
  content: Block[];
  html: string;
  toc: ReturnType<typeof tableOfContents>;
  faqs: ReturnType<typeof collectFaq>;
} {
  const blocks = normalizeBlocks(content || []);
  return {
    content: blocks,
    html: blocksToHtml(blocks),
    toc: tableOfContents(blocks),
    faqs: collectFaq(blocks),
  };
}

/**
 * Blog service. Extends the generic CRUD with content-specific behaviour:
 * slug generation, author resolution, read-time, and status transitions.
 */
class BlogService extends CrudService<IBlog> {
  constructor() {
    super(blogRepo, {
      searchableFields: ['title', 'excerpt', 'tags'],
      uniqueField: 'slug',
      withRelations: true,
      defaultSort: { date: -1 },
      // A post's content, html, toc and faqs are 15 KB a row, and no list shows them.
      listFields: [
        'slug', 'title', 'category', 'categorySlug', 'kind', 'status', 'featured', 'trending', 'popular',
        'date', 'updated', 'publishedAt', 'createdAt', 'updatedAt',
      ],
    });
  }

  /**
   * An admin read always carries `writtenDate`, null when unset: the row
   * mapper leaves null fields out, and the editor shows its Dates box only for
   * an API whose posts come back with the key (admin-frontend lib/blogDates.ts).
   * Every write here returns through this read too.
   */
  async getById(id: string): Promise<IBlog> {
    const doc = await super.getById(id);
    return KEEPS_WRITTEN_DATE ? { ...doc, writtenDate: doc.writtenDate ?? null } : doc;
  }

  private slugExists = async (candidate: string, excludeId?: string): Promise<boolean> => {
    const foundId = await blogRepo.exists({ slug: candidate });
    return Boolean(foundId && foundId !== excludeId);
  };

  /** Resolve an author reference: accepts an id, an author `key`, or none. */
  private async resolveAuthor(input?: string): Promise<{ id?: string; key: string }> {
    if (!input) return { key: '' };
    // Try by id first, then by key — the pre-migration order, with the
    // 24-character ObjectId test replaced by a UUID test.
    const byId = UUID_RE.test(input) ? await authorRepo.findById(input) : null;
    const author = byId ?? (await authorRepo.findOne({ key: input.toLowerCase() }));
    if (!author) return { key: input };
    return { id: String(author.id), key: author.key };
  }

  async createBlog(payload: Partial<IBlog> & { author?: string }): Promise<IBlog> {
    if (!payload.title) throw ApiError.badRequest('Title is required');

    const slug = await uniqueSlug(payload.slug || payload.title, (c) => this.slugExists(c));
    assertTitleMatchesSlug(payload.title, slug);
    const { id: authorId, key: authorKey } = await this.resolveAuthor(payload.author as string);

    const derived = deriveContentFields((payload.content as Block[]) || []);
    // A post created as published is published today, so `date` is right for
    // both; a draft keeps its writing day in `date` until its first publish.
    const date = payload.date || todayInIndia();
    const status = (payload.status as ContentStatus) ?? CONTENT_STATUS.DRAFT;

    const created = await blogRepo.insert({
      ...payload,
      slug,
      author: authorId ?? null,
      authorKey,
      ...derived,
      status,
      date,
      updated: payload.updated || date,
      readTime: payload.readTime || estimateReadTime(derived.content),
      // Mirrors the hook: publishing for the first time stamps publishedAt.
      publishedAt:
        status === CONTENT_STATUS.PUBLISHED
          ? (payload.publishedAt ?? new Date().toISOString())
          : (payload.publishedAt ?? null),
    });

    return this.getById(String(created.id));
  }

  async updateBlog(id: string, payload: Partial<IBlog> & { author?: string }): Promise<IBlog> {
    const doc = await blogRepo.findById(id);
    if (!doc) throw ApiError.notFound('Blog not found');

    const update: Record<string, unknown> = {};

    if (payload.slug && payload.slug !== doc.slug) {
      update.slug = await uniqueSlug(payload.slug, (c) => this.slugExists(c, id));
    }
    if (payload.title !== undefined && payload.title !== doc.title) {
      assertTitleMatchesSlug(payload.title, (update.slug as string | undefined) ?? doc.slug);
    }

    if (payload.author !== undefined) {
      const { id: authorId, key } = await this.resolveAuthor(payload.author as string);
      update.author = authorId ?? null;
      update.authorKey = key;
    }

    // The exact assignable allow-list the previous implementation used.
    const assignable: (keyof IBlog)[] = [
      'title',
      'category',
      'categorySlug',
      'kind',
      'excerpt',
      'status',
      'featured',
      'trending',
      'popular',
      'tags',
      'featuredImage',
      'date',
      'updated',
      'writtenDate',
      'seo',
    ];
    for (const key of assignable) {
      if (payload[key] !== undefined) update[key] = payload[key];
    }

    if (payload.content !== undefined) {
      const derived = deriveContentFields((payload.content as Block[]) || []);
      Object.assign(update, derived);
      // Refresh read time when content changes unless explicitly provided.
      update.readTime = payload.readTime || estimateReadTime(derived.content);
    } else if (payload.readTime) {
      update.readTime = payload.readTime;
    }

    // Hook parity: first transition to `published` stamps publishedAt. It also
    // makes the publish day the public date (lib/blogDates.ts), taking this
    // save's own date edits into account.
    if (
      payload.status !== undefined &&
      payload.status === CONTENT_STATUS.PUBLISHED &&
      !doc.publishedAt
    ) {
      update.publishedAt = new Date().toISOString();
      if (KEEPS_WRITTEN_DATE) {
        Object.assign(
          update,
          firstPublishDates({
            date: (update.date as string | undefined) ?? doc.date,
            writtenDate: update.writtenDate !== undefined ? (update.writtenDate as string | null) : doc.writtenDate,
            updated: (update.updated as string | undefined) ?? doc.updated,
          }),
        );
      }
    }

    // A publish date moved in the admin drags `updated` along when it would be
    // left earlier: the site would show "Last updated" before the publish day.
    if (update.date !== undefined && day(update.date) !== day(doc.date)) {
      const nextUpdated = day((update.updated as string | undefined) ?? doc.updated);
      if (nextUpdated && nextUpdated < day(update.date)) update.updated = day(update.date);
    }

    // Hook parity: `updated` defaults to `date` when left empty.
    const nextUpdated = (update.updated as string) ?? doc.updated;
    if (!nextUpdated) update.updated = (update.date as string) ?? doc.date;

    const saved = await blogRepo.updateById(id, update);
    if (!saved) throw ApiError.notFound('Blog not found');
    return this.getById(id);
  }

  /** Change publish status (draft/published/archived). */
  async setStatus(id: string, status: ContentStatus): Promise<IBlog> {
    const doc = await blogRepo.findById(id);
    if (!doc) throw ApiError.notFound('Blog not found');

    const update: Record<string, unknown> = { status };
    if (status === CONTENT_STATUS.PUBLISHED && !doc.publishedAt) {
      update.publishedAt = new Date().toISOString();
      // The bulk Publish goes through here too.
      if (KEEPS_WRITTEN_DATE) Object.assign(update, firstPublishDates(doc));
    }

    const saved = await blogRepo.updateById(id, update);
    if (!saved) throw ApiError.notFound('Blog not found');
    return this.getById(id);
  }

  /** Duplicate a post as a fresh draft with a new slug. */
  async duplicate(id: string): Promise<IBlog> {
    const source = await blogRepo.findById(id);
    if (!source) throw ApiError.notFound('Blog not found');

    const baseSlug = `${source.slug}-copy`;
    const slug = await uniqueSlug(baseSlug, (c) => this.slugExists(c));
    const today = todayInIndia();

    // `author` comes back from findById as a populated object; the repository
    // accepts either that or a bare id, so it round-trips unchanged.
    const clone = await blogRepo.insert({
      ...source,
      id: undefined,
      _id: undefined,
      slug,
      title: `${source.title} (Copy)`,
      status: CONTENT_STATUS.DRAFT,
      featured: false,
      trending: false,
      popular: false,
      publishedAt: null,
      date: today,
      updated: today,
      writtenDate: null,
      createdAt: undefined,
      updatedAt: undefined,
    });

    return this.getById(String(clone.id));
  }

  /** Distinct tag list for filter UIs — replaces Blog.distinct('tags'). */
  async distinctTags(): Promise<string[]> {
    return blogRepo.distinctTags();
  }
}

export const blogService = new BlogService();
