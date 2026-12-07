import { courseRepo, courseCategoryRepo } from '../repositories';
import { ICourse } from '../interfaces/common';
import { CrudService } from './CrudService';
import { uniqueSlug } from '../utils/slug';
import { ApiError } from '../utils/ApiError';
import { toSlug } from '../utils/slug';
import { keepsCourseVideo } from '../lib/courseVideo';

/**
 * The course video link as the database keeps it: trimmed, and null for "no
 * video" (the admin's box left empty). Only when the write mentions it.
 *
 * While the column is switched off (lib/courseVideo.ts), a link is refused
 * instead of being dropped without a word; an empty value changes nothing, so
 * every other edit still saves.
 */
function courseVideoUpdate(payload: Partial<ICourse>): Pick<Partial<ICourse>, 'videoUrl'> {
  if (!Object.prototype.hasOwnProperty.call(payload, 'videoUrl')) return {};
  const link = typeof payload.videoUrl === 'string' ? payload.videoUrl.trim() : '';
  if (!keepsCourseVideo()) {
    if (link) {
      throw ApiError.badRequest(
        'Course videos are not switched on in this server yet. They need the video_url database column and then the switch in the server code (db/schema.ts).',
      );
    }
    return {};
  }
  return { videoUrl: link || null };
}

/** Course service — generic CRUD plus slug generation and the trainer join. */
class CourseService extends CrudService<ICourse> {
  constructor() {
    super(courseRepo, {
      searchableFields: ['title', 'tagline', 'description', 'category'],
      uniqueField: 'slug',
      withRelations: true,
      defaultSort: { order: 1, title: 1 },
      listFields: ['slug', 'title', 'category', 'duration', 'status', 'featured', 'order', 'createdAt', 'updatedAt'],
    });
  }

  /**
   * The admin's course record. With the video switched on it always carries
   * `videoUrl`, null when there is none: rowToApi drops null fields, and the
   * admin merges a saved record into the one it holds, so without the key a
   * removed video would come back into the form until the next read.
   * Every write here returns through this read too.
   */
  async getById(id: string): Promise<ICourse> {
    const doc = await super.getById(id);
    return keepsCourseVideo() ? { ...doc, videoUrl: doc.videoUrl ?? null } : doc;
  }

  private slugExists = async (candidate: string, excludeId?: string): Promise<boolean> => {
    const foundId = await courseRepo.exists({ slug: candidate });
    return Boolean(foundId && foundId !== excludeId);
  };

  private async normalizeCategory(
    category: unknown,
  ): Promise<string | undefined> {
    if (typeof category !== 'string') {
      return undefined;
    }

    const value = category.trim();

    if (!value) {
      return undefined;
    }

    // The admin form submits the category's display name. Match that first —
    // a category's stored slug can differ from toSlug(name) (e.g. "Cloud &
    // DevOps" saved as "cloud-devops"), so a slug-only lookup would miss it.
    const categoryDoc =
      (await courseCategoryRepo.findOne({ name: value })) ??
      (await courseCategoryRepo.findOne({ slug: toSlug(value) }));

    if (!categoryDoc) {
      throw ApiError.badRequest(
        'Please select a valid course category',
      );
    }

    if (!categoryDoc.isActive) {
      throw ApiError.badRequest(
        'The selected course category is inactive',
      );
    }

    return categoryDoc.name;
  }

  async createCourse(
    payload: Partial<ICourse>,
  ): Promise<ICourse> {
    if (!payload.title) {
      throw ApiError.badRequest(
        'Title is required',
      );
    }

    const category =
      await this.normalizeCategory(
        payload.category,
      );

    if (!category) {
      throw ApiError.badRequest(
        'Course category is required',
      );
    }

    const slug = await uniqueSlug(
      payload.slug || payload.title,
      (c) => this.slugExists(c),
    );

    const created = await courseRepo.insert({
      ...payload,
      ...courseVideoUpdate(payload),
      category,
      slug,
    });

    return this.getById(String(created.id));
  }

  async updateCourse(id: string, payload: Partial<ICourse>): Promise<ICourse> {
    const doc = await courseRepo.findById(id);
    if (!doc) throw ApiError.notFound('Course not found');

    const update: Record<string, unknown> = {
      ...payload,
      ...courseVideoUpdate(payload),
    };

    if (payload.category !== undefined) {
      update.category =
        await this.normalizeCategory(
          payload.category,
        );
    }

    if (
      payload.slug && 
      payload.slug !== doc.slug
    ) {
      update.slug = await uniqueSlug(
        payload.slug,
        (c) => this.slugExists(c, id),
      );
    }

    const saved = await courseRepo.updateById(id, update);
    if (!saved) throw ApiError.notFound('Course not found');
    return this.getById(id);
  }
}

export const courseService = new CourseService();
