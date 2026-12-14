/**
 * Product type routing — immutable productType from creation flow → correct listing/storage.
 */
import { AppError } from "../middlewares/errorHandler.js";
import { prisma } from "../utils/prisma.js";
import { appCache } from "../utils/cache.js";

export const PRODUCT_TYPES = {
  LEARNING_UNIVERSE: "learning-universe",
  PREMIUM_COURSE: "premium-course",
  FREE_COURSE: "free-course",
  FREE_RESOURCE: "free-learning-resource",
} as const;

export type ProductType = (typeof PRODUCT_TYPES)[keyof typeof PRODUCT_TYPES];

export type CreationSource = "ai-architect" | "branding-draft" | "manual" | "academic-studio";

export type ListingTable = "learning_universe" | "resource_course" | "course";

/** Catalog visibility flags — stored in LearningUniverse.structuredData.catalogVisibility */
export const CATALOG_VISIBILITY = {
  FREE_LIBRARY: "FREE_LIBRARY",
  PREMIUM_LIBRARY: "PREMIUM_LIBRARY",
  LEARNING_UNIVERSE_LIBRARY: "LEARNING_UNIVERSE_LIBRARY",
  FEATURED_HOME: "FEATURED_HOME",
  TRENDING: "TRENDING",
  EDITOR_PICK: "EDITOR_PICK",
  AI_RECOMMENDED: "AI_RECOMMENDED",
} as const;

export type CatalogVisibilityFlag = (typeof CATALOG_VISIBILITY)[keyof typeof CATALOG_VISIBILITY];

export const LANDING_VISIBILITY_FLAGS: CatalogVisibilityFlag[] = [
  CATALOG_VISIBILITY.FEATURED_HOME,
  CATALOG_VISIBILITY.TRENDING,
  CATALOG_VISIBILITY.EDITOR_PICK,
  CATALOG_VISIBILITY.AI_RECOMMENDED,
];

export interface ProductSyncInput {
  universeId: string;
  productType: ProductType;
  instructorId: string;
  title: string;
  subtitle?: string;
  description?: string;
  thumbnail?: string | null;
  bannerUrl?: string | null;
  categoryId?: string | null;
  difficulty?: string;
  price?: number;
  sourceProjectId?: string;
  creationSource: CreationSource;
}

export interface ProductSyncResult {
  productType: ProductType;
  universeId: string;
  listingEntityId: string;
  listingTable: ListingTable;
  linkedCourseId?: string;
  linkedResourceCourseId?: string;
}

export function parseProductType(value: string | null | undefined, fallback?: ProductType): ProductType {
  const v = (value || "").trim();
  if (v === PRODUCT_TYPES.PREMIUM_COURSE) return PRODUCT_TYPES.PREMIUM_COURSE;
  if (v === PRODUCT_TYPES.FREE_COURSE) return PRODUCT_TYPES.FREE_COURSE;
  if (v === PRODUCT_TYPES.FREE_RESOURCE) return PRODUCT_TYPES.FREE_RESOURCE;
  if (v === PRODUCT_TYPES.LEARNING_UNIVERSE) return PRODUCT_TYPES.LEARNING_UNIVERSE;
  if (fallback) return fallback;
  return PRODUCT_TYPES.LEARNING_UNIVERSE;
}

export function getProductTypeFromStructuredData(structuredData: unknown): ProductType | null {
  if (!structuredData || typeof structuredData !== "object" || Array.isArray(structuredData)) return null;
  const pt = (structuredData as Record<string, unknown>).productType;
  return typeof pt === "string" ? parseProductType(pt) : null;
}

/** Resolve product type from explicit field or legacy link metadata. */
export function inferProductType(structuredData: unknown): ProductType {
  const explicit = getProductTypeFromStructuredData(structuredData);
  if (explicit) return explicit;
  const rec = readStructuredRecord(structuredData);
  if (hasCatalogVisibility(rec, CATALOG_VISIBILITY.FREE_LIBRARY)) {
    return PRODUCT_TYPES.FREE_COURSE;
  }
  if (hasCatalogVisibility(rec, CATALOG_VISIBILITY.PREMIUM_LIBRARY)) {
    return PRODUCT_TYPES.PREMIUM_COURSE;
  }
  if (typeof rec.linkedResourceCourseId === "string" && rec.linkedResourceCourseId) {
    return PRODUCT_TYPES.FREE_COURSE;
  }
  if (typeof rec.linkedCourseId === "string" && rec.linkedCourseId) {
    return PRODUCT_TYPES.PREMIUM_COURSE;
  }
  return PRODUCT_TYPES.LEARNING_UNIVERSE;
}

export function isLearningUniverseListingProduct(productType: ProductType): boolean {
  return productType === PRODUCT_TYPES.LEARNING_UNIVERSE;
}

export function isFreeLearningProduct(productType: ProductType): boolean {
  return productType === PRODUCT_TYPES.FREE_COURSE || productType === PRODUCT_TYPES.FREE_RESOURCE;
}

export function defaultCatalogVisibilityForProduct(productType: ProductType): CatalogVisibilityFlag[] {
  switch (productType) {
    case PRODUCT_TYPES.FREE_COURSE:
    case PRODUCT_TYPES.FREE_RESOURCE:
      return [CATALOG_VISIBILITY.FREE_LIBRARY];
    case PRODUCT_TYPES.PREMIUM_COURSE:
      return [CATALOG_VISIBILITY.PREMIUM_LIBRARY, CATALOG_VISIBILITY.FEATURED_HOME];
    default:
      return [CATALOG_VISIBILITY.LEARNING_UNIVERSE_LIBRARY, CATALOG_VISIBILITY.FEATURED_HOME];
  }
}

export function getCatalogVisibility(structuredData: unknown): CatalogVisibilityFlag[] {
  const rec = readStructuredRecord(structuredData);
  const raw = rec.catalogVisibility;
  if (Array.isArray(raw)) {
    return raw.filter((v): v is CatalogVisibilityFlag => typeof v === "string");
  }
  const pt = getProductTypeFromStructuredData(rec) ?? PRODUCT_TYPES.LEARNING_UNIVERSE;
  const base = defaultCatalogVisibilityForProduct(pt);
  if (rec.featureOnHomepage === true || rec.featuredHome === true) {
    return [...base, CATALOG_VISIBILITY.FEATURED_HOME];
  }
  return base;
}

export function hasCatalogVisibility(structuredData: unknown, flag: CatalogVisibilityFlag): boolean {
  return getCatalogVisibility(structuredData).includes(flag);
}

export function isFeaturedOnHomepage(structuredData: unknown): boolean {
  const rec = readStructuredRecord(structuredData);
  if (rec.featureOnHomepage === true || rec.featuredHome === true) return true;
  return LANDING_VISIBILITY_FLAGS.some((f) => hasCatalogVisibility(structuredData, f));
}

export function mergePublishStructuredData(
  existing: unknown,
  incoming: Record<string, unknown>
): Record<string, unknown> {
  const prev = readStructuredRecord(existing);
  const productType =
    getProductTypeFromStructuredData(prev) ??
    getProductTypeFromStructuredData(incoming) ??
    PRODUCT_TYPES.LEARNING_UNIVERSE;

  let visibility = getCatalogVisibility(prev);
  if (!visibility.length) {
    visibility = defaultCatalogVisibilityForProduct(productType);
  }

  return {
    ...incoming,
    productType: prev.productType ?? incoming.productType ?? productType,
    creationSource: prev.creationSource ?? incoming.creationSource,
    creationMode: prev.creationMode ?? incoming.creationMode,
    immutableProductType: prev.immutableProductType ?? true,
    linkedCourseId: prev.linkedCourseId ?? incoming.linkedCourseId,
    linkedResourceCourseId: prev.linkedResourceCourseId ?? incoming.linkedResourceCourseId,
    sourceProjectId: incoming.sourceProjectId ?? prev.sourceProjectId,
    catalogVisibility: visibility,
    featureOnHomepage: prev.featureOnHomepage ?? false,
    featuredHome: prev.featuredHome ?? false,
    // Preserve Architect certificate settings across republish (do not wipe → default true)
    completionRules: prev.completionRules ?? incoming.completionRules,
    aiArchitect: prev.aiArchitect ?? incoming.aiArchitect,
  };
}

/** After publish — route listing records to the correct catalog only. */
export async function syncCatalogOnPublish(universeId: string): Promise<void> {
  const universe = await prisma.learningUniverse.findUnique({
    where: { id: universeId },
    select: {
      id: true,
      title: true,
      subtitle: true,
      description: true,
      thumbnail: true,
      bannerUrl: true,
      price: true,
      categoryId: true,
      difficulty: true,
      instructorId: true,
      structuredData: true,
    },
  });
  if (!universe) return;

  const structured = readStructuredRecord(universe.structuredData);
  const productType = inferProductType(structured);
  let linkedCourseId =
    typeof structured.linkedCourseId === "string" ? structured.linkedCourseId : undefined;
  const cardImage = resolveProductCardImage(universe.bannerUrl, universe.thumbnail);

  const baseVisibility = defaultCatalogVisibilityForProduct(productType);
  const visibility = new Set<CatalogVisibilityFlag>(baseVisibility);
  for (const flag of getCatalogVisibility(structured)) {
    if (LANDING_VISIBILITY_FLAGS.includes(flag)) visibility.add(flag);
  }
  if (structured.featureOnHomepage === true || structured.featuredHome === true) {
    visibility.add(CATALOG_VISIBILITY.FEATURED_HOME);
  }

  await prisma.learningUniverse.update({
    where: { id: universeId },
    data: {
      structuredData: {
        ...structured,
        productType,
        immutableProductType: true,
        catalogVisibility: [...visibility],
      } as object,
      ...(cardImage ? { thumbnail: cardImage } : {}),
    },
  });

  if (isFreeLearningProduct(productType)) {
    await prisma.resourceCourse.upsert({
      where: { id: universeId },
      create: {
        id: universeId,
        title: universe.title,
        description: universe.description || universe.subtitle || "",
        thumbnail: cardImage,
        instructorId: universe.instructorId,
        published: true,
      },
      update: {
        title: universe.title,
        description: universe.description || universe.subtitle || "",
        thumbnail: cardImage,
        published: true,
      },
    });

    if (linkedCourseId) {
      await prisma.course
        .update({
          where: { id: linkedCourseId },
          data: { status: "draft" },
        })
        .catch(() => {});
    }
    return;
  }

  await prisma.resourceCourse
    .updateMany({
      where: { id: universeId },
      data: { published: false },
    })
    .catch(() => {});

  const shouldPublishCanonicalCourse =
    productType === PRODUCT_TYPES.PREMIUM_COURSE || productType === PRODUCT_TYPES.LEARNING_UNIVERSE;

  if (shouldPublishCanonicalCourse) {
    if (!linkedCourseId) {
      const synced = await syncProductListingRecord({
        universeId,
        productType,
        instructorId: universe.instructorId,
        title: universe.title,
        subtitle: universe.subtitle ?? undefined,
        description: universe.description ?? undefined,
        thumbnail: cardImage ?? null,
        categoryId: universe.categoryId,
        difficulty: universe.difficulty ?? undefined,
        price: universe.price,
        creationSource: "academic-studio",
      });
      linkedCourseId = synced.linkedCourseId;
    }

    if (linkedCourseId) {
      try {
        await prisma.course.update({
          where: { id: linkedCourseId },
          data: {
            status: "published",
            publishedAt: new Date(),
            title: universe.title,
            subtitle: universe.subtitle ?? undefined,
            description: universe.description ?? undefined,
            price: universe.price,
            thumbnail: cardImage,
            bannerUrl: universe.bannerUrl || cardImage,
            categoryId: universe.categoryId ?? undefined,
            difficulty: normalizeDifficulty(universe.difficulty),
          },
        });
      } catch (updateErr) {
        console.warn("[syncCatalogOnPublish] Course update with categoryId failed, retrying without categoryId:", updateErr);
        try {
          await prisma.course.update({
            where: { id: linkedCourseId },
            data: {
              status: "published",
              publishedAt: new Date(),
              title: universe.title,
              subtitle: universe.subtitle ?? undefined,
              description: universe.description ?? undefined,
              price: universe.price,
              thumbnail: cardImage,
              bannerUrl: universe.bannerUrl || cardImage,
              difficulty: normalizeDifficulty(universe.difficulty),
            },
          });
        } catch (err2) {
          console.error("[syncCatalogOnPublish] Failed to update course status to published:", err2);
        }
      }

      // Populate curriculum sections & lectures from backing Learning Universe
      try {
        const { populateCourseSectionsFromBackingStore } = await import("../controllers/coursesController.js");
        await populateCourseSectionsFromBackingStore(linkedCourseId, { force: true, universeId });
      } catch (popErr) {
        console.error("[syncCatalogOnPublish] Failed to populate course sections from LU:", popErr);
      }

      try {
        const { syncProductFromCourse } = await import("./productCatalogService.js");
        await syncProductFromCourse(linkedCourseId);
      } catch (prodErr) {
        console.error("[syncCatalogOnPublish] Failed to sync product from course:", prodErr);
      }
    }
  }

  const { syncProductFromLearningUniverse } = await import("./productCatalogService.js");
  await syncProductFromLearningUniverse(universeId).catch(() => {});

  invalidatePremiumCourseIdCache();
  appCache.invalidate("courses:");
  appCache.invalidate("universes:");
  appCache.invalidate("resources:");
}

/** Remove sibling catalog listings when a universe is unpublished. */
export async function syncCatalogOnUnpublish(universeId: string): Promise<void> {
  const universe = await prisma.learningUniverse.findUnique({
    where: { id: universeId },
    select: { structuredData: true },
  });
  if (!universe) return;

  const structured = readStructuredRecord(universe.structuredData);
  const productType = inferProductType(structured);
  const linkedCourseId =
    typeof structured.linkedCourseId === "string" ? structured.linkedCourseId : undefined;

  await prisma.resourceCourse
    .updateMany({
      where: { id: universeId },
      data: { published: false },
    })
    .catch(() => {});

  if (productType === PRODUCT_TYPES.PREMIUM_COURSE && linkedCourseId) {
    await prisma.course
      .update({
        where: { id: linkedCourseId },
        data: { status: "draft" },
      })
      .catch(() => {});
  }

  const { syncProductOnUnpublish } = await import("./productCatalogService.js");
  await syncProductOnUnpublish({ learningUniverseId: universeId }).catch(() => {});

  invalidatePremiumCourseIdCache();
  appCache.invalidate("courses:");
  appCache.invalidate("universes:");
  appCache.invalidate("resources:");
}

export function assertProductTypeMatch(
  expected: ProductType,
  actual: ProductType | null | undefined,
  context: string
): void {
  if (!actual) return;
  if (actual !== expected) {
    throw new AppError(
      422,
      `Product type mismatch in ${context}: expected "${expected}" but found "${actual}". Generation aborted.`
    );
  }
}

export function expectedListingTable(productType: ProductType): ListingTable {
  switch (productType) {
    case PRODUCT_TYPES.FREE_COURSE:
    case PRODUCT_TYPES.FREE_RESOURCE:
      return "resource_course";
    case PRODUCT_TYPES.PREMIUM_COURSE:
      return "course";
    default:
      return "learning_universe";
  }
}

function normalizeDifficulty(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.includes("begin")) return "beginner";
  if (lower.includes("inter")) return "intermediate";
  if (lower.includes("adv")) return "advanced";
  return undefined;
}

export function readStructuredRecord(structuredData: unknown): Record<string, unknown> {
  if (!structuredData || typeof structuredData !== "object" || Array.isArray(structuredData)) return {};
  return structuredData as Record<string, unknown>;
}

export function validateProductPersistence(
  expectedProductType: ProductType,
  syncResult: ProductSyncResult
): void {
  if (syncResult.productType !== expectedProductType) {
    throw new AppError(
      422,
      `Product routing failed: expected "${expectedProductType}" but routed as "${syncResult.productType}".`
    );
  }
  const expectedTable = expectedListingTable(expectedProductType);
  if (syncResult.listingTable !== expectedTable) {
    throw new AppError(
      422,
      `Storage mismatch: "${expectedProductType}" must use "${expectedTable}" but got "${syncResult.listingTable}".`
    );
  }
}

export async function syncProductListingRecord(input: ProductSyncInput): Promise<ProductSyncResult> {
  const universe = await prisma.learningUniverse.findUnique({ where: { id: input.universeId } });
  if (!universe) throw new AppError(404, "Learning Universe draft not found for product sync");
  if (universe.instructorId !== input.instructorId) throw new AppError(403, "Unauthorized product sync");

  const existingStructured = readStructuredRecord(universe.structuredData);
  const existingProductType = getProductTypeFromStructuredData(existingStructured);

  if (existingProductType && existingProductType !== input.productType) {
    throw new AppError(
      422,
      `Product type is immutable: this draft is "${existingProductType}" and cannot become "${input.productType}".`
    );
  }

  assertProductTypeMatch(input.productType, existingProductType, "structuredData");

  let linkedCourseId = typeof existingStructured.linkedCourseId === "string" ? existingStructured.linkedCourseId : undefined;
  let linkedResourceCourseId =
    typeof existingStructured.linkedResourceCourseId === "string"
      ? existingStructured.linkedResourceCourseId
      : undefined;

  const desc = input.description || input.subtitle || "";
  const listingTable = expectedListingTable(input.productType);
  let listingEntityId = input.universeId;

  if (input.productType === PRODUCT_TYPES.FREE_COURSE || input.productType === PRODUCT_TYPES.FREE_RESOURCE) {
    linkedResourceCourseId = input.universeId;
    await prisma.resourceCourse.upsert({
      where: { id: input.universeId },
      create: {
        id: input.universeId,
        title: input.title,
        description: desc,
        thumbnail: input.thumbnail || undefined,
        instructorId: input.instructorId,
        published: false,
      },
      update: {
        title: input.title,
        description: desc,
        thumbnail: input.thumbnail || undefined,
      },
    });
    listingEntityId = input.universeId;
  } else if (
    input.productType === PRODUCT_TYPES.PREMIUM_COURSE ||
    input.productType === PRODUCT_TYPES.LEARNING_UNIVERSE
  ) {
    if (linkedCourseId) {
      const existingCourse = await prisma.course.findFirst({
        where: { id: linkedCourseId, instructorId: input.instructorId },
      });
      if (existingCourse) {
        try {
          await prisma.course.update({
            where: { id: linkedCourseId },
            data: {
              title: input.title,
              subtitle: input.subtitle,
              description: desc,
              thumbnail: input.thumbnail || input.bannerUrl || undefined,
              bannerUrl: input.bannerUrl || input.thumbnail || undefined,
              categoryId: input.categoryId || undefined,
              difficulty: normalizeDifficulty(input.difficulty),
              price: typeof input.price === "number" ? input.price : existingCourse.price,
            },
          });
        } catch {
          await prisma.course.update({
            where: { id: linkedCourseId },
            data: {
              title: input.title,
              subtitle: input.subtitle,
              description: desc,
              thumbnail: input.thumbnail || input.bannerUrl || undefined,
              bannerUrl: input.bannerUrl || input.thumbnail || undefined,
              difficulty: normalizeDifficulty(input.difficulty),
              price: typeof input.price === "number" ? input.price : existingCourse.price,
            },
          }).catch(() => {});
        }
      } else {
        linkedCourseId = undefined;
      }
    }

    if (!linkedCourseId) {
      let course;
      try {
        course = await prisma.course.create({
          data: {
            title: input.title,
            subtitle: input.subtitle,
            description: desc,
            price: typeof input.price === "number" ? input.price : 0,
            thumbnail: input.thumbnail || input.bannerUrl || undefined,
            bannerUrl: input.bannerUrl || input.thumbnail || undefined,
            categoryId: input.categoryId || undefined,
            difficulty: normalizeDifficulty(input.difficulty),
            language: "en",
            status: "draft",
            instructorId: input.instructorId,
            aiContent: JSON.stringify({
              productType: input.productType,
              academicStudio: {
                learningUniverseId: input.universeId,
                sourceProjectId: input.sourceProjectId,
              },
            }),
          },
        });
      } catch {
        course = await prisma.course.create({
          data: {
            title: input.title,
            subtitle: input.subtitle,
            description: desc,
            price: typeof input.price === "number" ? input.price : 0,
            thumbnail: input.thumbnail || input.bannerUrl || undefined,
            bannerUrl: input.bannerUrl || input.thumbnail || undefined,
            difficulty: normalizeDifficulty(input.difficulty),
            language: "en",
            status: "draft",
            instructorId: input.instructorId,
            aiContent: JSON.stringify({
              productType: input.productType,
              academicStudio: {
                learningUniverseId: input.universeId,
                sourceProjectId: input.sourceProjectId,
              },
            }),
          },
        });
      }
      linkedCourseId = course.id;
    }
    listingEntityId = linkedCourseId;

    if (linkedCourseId) {
      import("../controllers/coursesController.js")
        .then((m) => m.populateCourseSectionsFromBackingStore(linkedCourseId!))
        .catch(() => {});
    }
  }

  const structuredData = {
    ...existingStructured,
    productType: input.productType,
    creationSource: input.creationSource,
    creationMode: input.creationSource === "ai-architect" ? "ai-generation" : "authoring",
    immutableProductType: true,
    sourceProjectId:
      typeof input.sourceProjectId === "string"
        ? input.sourceProjectId
        : typeof existingStructured.sourceProjectId === "string"
          ? existingStructured.sourceProjectId
          : undefined,
    linkedCourseId,
    linkedResourceCourseId,
  };

  await prisma.learningUniverse.update({
    where: { id: input.universeId },
    data: { structuredData: structuredData as object },
  });

  return {
    productType: input.productType,
    universeId: input.universeId,
    listingEntityId,
    listingTable,
    linkedCourseId,
    linkedResourceCourseId,
  };
}

export function buildStructuredDataProductMeta(
  productType: ProductType,
  creationSource: CreationSource,
  extras?: Record<string, unknown>
): Record<string, unknown> {
  return {
    productType,
    creationSource,
    creationMode: creationSource === "ai-architect" ? "ai-generation" : "authoring",
    immutableProductType: true,
    ...extras,
  };
}

export function filterUniversesForLuListing<T extends { structuredData: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => inferProductType(row.structuredData) === PRODUCT_TYPES.LEARNING_UNIVERSE);
}

/** Instructor dashboard — premium courses are listed under Courses via linkedCourseId. */
export function filterUniversesForInstructorMine<T extends { structuredData: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => inferProductType(row.structuredData) !== PRODUCT_TYPES.PREMIUM_COURSE);
}

export function findPremiumUniverseForLinkedCourse<T extends { id: string; structuredData: unknown }>(
  courseId: string,
  universes: T[]
): T | undefined {
  return universes.find((u) => {
    const pt = inferProductType(u.structuredData);
    if (pt !== PRODUCT_TYPES.PREMIUM_COURSE && pt !== PRODUCT_TYPES.LEARNING_UNIVERSE) return false;
    const linked = readStructuredRecord(u.structuredData).linkedCourseId;
    return linked === courseId;
  });
}

/** Single publish status for premium courses backed by a Learning Universe. */
export function resolvePremiumCourseDisplayStatus(
  courseStatus: string,
  universeStatus?: string | null
): "draft" | "published" {
  if (courseStatus === "published" || universeStatus === "published") return "published";
  return "draft";
}

export async function syncPremiumUniverseStatusFromCourse(
  courseId: string,
  status: "draft" | "published",
  instructorId: string
): Promise<void> {
  const universes = await prisma.learningUniverse.findMany({
    where: { instructorId },
    select: { id: true, structuredData: true, title: true },
  });
  let linked = findPremiumUniverseForLinkedCourse(courseId, universes);

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: {
          lectures: {
            orderBy: { order: "asc" },
            include: {
              quiz: {
                include: {
                  questions: {
                    orderBy: { order: "asc" },
                    include: { options: { orderBy: { order: "asc" } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!course) return;

  if (!linked) {
    const matchingTitle = universes.find(
      (u) => u.title.trim().toLowerCase() === course.title.trim().toLowerCase()
    );
    if (matchingTitle) {
      linked = matchingTitle;
      const structured = readStructuredRecord(linked.structuredData);
      await prisma.learningUniverse.update({
        where: { id: linked.id },
        data: {
          structuredData: {
            ...structured,
            productType: PRODUCT_TYPES.PREMIUM_COURSE,
            linkedCourseId: course.id,
            catalogVisibility: [CATALOG_VISIBILITY.PREMIUM_LIBRARY, CATALOG_VISIBILITY.FEATURED_HOME],
          } as object,
        },
      }).catch(() => {});
    }
  }

  let universeId: string;

  if (!linked) {
    let createdUniverse: { id: string } | null = null;
    try {
      createdUniverse = await prisma.learningUniverse.create({
        data: {
          title: course.title,
          subtitle: course.subtitle,
          description: course.description || course.title,
          price: course.price,
          thumbnail: course.thumbnail,
          bannerUrl: course.bannerUrl,
          bannerType: course.bannerType,
          difficulty: normalizeDifficulty(course.difficulty) || "beginner",
          language: course.language || "en",
          status,
          publishedAt: status === "published" ? (course.publishedAt || new Date()) : null,
          instructorId,
          categoryId: course.categoryId,
          dslSource: "",
          structuredData: {
            productType: PRODUCT_TYPES.PREMIUM_COURSE,
            linkedCourseId: course.id,
            catalogVisibility: [CATALOG_VISIBILITY.PREMIUM_LIBRARY, CATALOG_VISIBILITY.FEATURED_HOME],
            creationSource: "manual",
          },
        },
      });
    } catch {
      try {
        createdUniverse = await prisma.learningUniverse.create({
          data: {
            title: course.title,
            subtitle: course.subtitle,
            description: course.description || course.title,
            price: course.price,
            thumbnail: course.thumbnail,
            bannerUrl: course.bannerUrl,
            bannerType: course.bannerType,
            difficulty: normalizeDifficulty(course.difficulty) || "beginner",
            language: course.language || "en",
            status,
            publishedAt: status === "published" ? (course.publishedAt || new Date()) : null,
            instructorId,
            dslSource: "",
            structuredData: {
              productType: PRODUCT_TYPES.PREMIUM_COURSE,
              linkedCourseId: course.id,
              catalogVisibility: [CATALOG_VISIBILITY.PREMIUM_LIBRARY, CATALOG_VISIBILITY.FEATURED_HOME],
              creationSource: "manual",
            },
          },
        });
      } catch (createErr) {
        console.error("[syncPremiumUniverseStatusFromCourse] Failed to create backing LearningUniverse:", createErr);
        return;
      }
    }
    universeId = createdUniverse.id;

    try {
      let aiObj: Record<string, unknown> = {};
      if (course.aiContent) {
        try {
          aiObj = JSON.parse(course.aiContent);
        } catch {}
      }
      const existingStudio = (aiObj.academicStudio as Record<string, unknown>) || {};
      aiObj.productType = PRODUCT_TYPES.PREMIUM_COURSE;
      aiObj.academicStudio = {
        ...existingStudio,
        learningUniverseId: universeId,
      };
      await prisma.course.update({
        where: { id: course.id },
        data: { aiContent: JSON.stringify(aiObj) },
      });
    } catch (linkErr) {
      console.error("[syncPremiumUniverseStatusFromCourse] Failed to link Course.aiContent:", linkErr);
    }
  } else {
    universeId = linked.id;
    await prisma.learningUniverse.update({
      where: { id: universeId },
      data: {
        status,
        publishedAt: status === "published" ? (course.publishedAt || new Date()) : null,
        title: course.title,
        subtitle: course.subtitle,
        description: course.description || course.title,
        price: course.price,
        thumbnail: course.thumbnail,
        bannerUrl: course.bannerUrl,
        difficulty: normalizeDifficulty(course.difficulty) || "beginner",
      },
    }).catch(() => {});
  }

  await syncCourseSectionsToUniverseTracks(course, universeId);

  if (status === "published") {
    await syncCatalogOnPublish(universeId);
  } else {
    await syncCatalogOnUnpublish(universeId);
  }
}

async function syncCourseSectionsToUniverseTracks(
  course: {
    id: string;
    title: string;
    description?: string | null;
    sections: Array<{
      id: string;
      title: string;
      order: number;
      lectures: Array<{
        id: string;
        title: string;
        type: string;
        content?: string | null;
        videoUrl?: string | null;
        videoType?: string | null;
        order: number;
      }>;
    }>;
  },
  universeId: string
): Promise<void> {
  if (!course.sections || course.sections.length === 0) return;

  try {
    const existingTracks = await prisma.learningUniverseTrack.findMany({
      where: { learningUniverseId: universeId },
      include: { modules: { include: { lessons: true } } },
    });

    const hasLessons = existingTracks.some((t) => t.modules.some((m) => m.lessons.length > 0));
    if (hasLessons) return;

    const track = await prisma.learningUniverseTrack.create({
      data: {
        title: course.title,
        description: course.description || course.title,
        learningUniverseId: universeId,
        order: 0,
      },
    });

    for (const section of course.sections) {
      const mod = await prisma.learningUniverseModule.create({
        data: {
          title: section.title,
          description: section.title,
          trackId: track.id,
          order: section.order,
        },
      });

      for (const lecture of section.lectures) {
        const lesson = await prisma.learningUniverseLesson.create({
          data: {
            title: lecture.title,
            moduleId: mod.id,
            order: lecture.order,
            contentBlocks: lecture.content ? ([{ type: "markdown", content: lecture.content }] as any) : undefined,
          },
        });

        if (lecture.videoUrl) {
          await prisma.learningUniverseVideo.create({
            data: {
              lessonId: lesson.id,
              url: lecture.videoUrl,
              type: lecture.videoType || "youtube",
              title: lecture.title,
              order: 0,
            },
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error("[syncCourseSectionsToUniverseTracks] Error synchronizing sections:", err);
  }
}

export async function resolveLinkedCourseIdForProject(
  projectId: string,
  instructorId: string
): Promise<string | undefined> {
  const universe = await prisma.learningUniverse.findFirst({
    where: { sourceProjectId: projectId, instructorId },
    select: { structuredData: true },
  });
  if (!universe) return undefined;
  const linked = readStructuredRecord(universe.structuredData).linkedCourseId;
  return typeof linked === "string" ? linked : undefined;
}

export function filterUniversesForFreeLibrary<T extends { structuredData: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => isFreeLearningProduct(inferProductType(row.structuredData)));
}

export function filterFeaturedHomeUniverses<T extends { structuredData: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => isFeaturedOnHomepage(row.structuredData));
}

let lastEnsurePremiumPublishSync = 0;
let cachedPremiumCourseIds: string[] | null = null;
let cachedFeaturedHomeCourseIds: string[] | null = null;
let cachedPremiumCourseIdsExpiresAt = 0;

let isEnsurePremiumSyncRunning = false;

export function invalidatePremiumCourseIdCache(): void {
  cachedPremiumCourseIds = null;
  cachedFeaturedHomeCourseIds = null;
  cachedPremiumCourseIdsExpiresAt = 0;
  lastEnsurePremiumPublishSync = 0;
}

/** Published premium courses — includes legacy standalone courses, excludes free-learning only. */
export async function ensurePremiumLinkedCoursesPublished(): Promise<void> {
  if (isEnsurePremiumSyncRunning) return;
  isEnsurePremiumSyncRunning = true;
  try {
    const publishedUniverses = await prisma.learningUniverse.findMany({
      where: { status: "published" },
      select: { structuredData: true, bannerUrl: true, thumbnail: true },
    });

    const cardImage = (bannerUrl?: string | null, thumbnail?: string | null) =>
      resolveProductCardImage(bannerUrl, thumbnail);

    for (const universe of publishedUniverses) {
      const pt = inferProductType(universe.structuredData);
      if (pt !== PRODUCT_TYPES.PREMIUM_COURSE && pt !== PRODUCT_TYPES.LEARNING_UNIVERSE) continue;
      const linkedCourseId = readStructuredRecord(universe.structuredData).linkedCourseId;
      if (typeof linkedCourseId !== "string") continue;
      const image = cardImage(universe.bannerUrl, universe.thumbnail);
      await prisma.course
        .updateMany({
          where: { id: linkedCourseId, status: { not: "published" } },
          data: {
            status: "published",
            publishedAt: new Date(),
            ...(image ? { thumbnail: image, bannerUrl: universe.bannerUrl || image } : {}),
          },
        })
        .catch((err) => {
          console.error(`[ensurePremiumLinkedCoursesPublished] Failed to sync course ${linkedCourseId}:`, err);
        });
    }
  } catch (err) {
    console.error("[ensurePremiumLinkedCoursesPublished] Unexpected error during sync:", err);
  } finally {
    isEnsurePremiumSyncRunning = false;
  }
}

export async function resolvePublishedPremiumCourseIds(forceRefresh = false): Promise<string[]> {
  const now = Date.now();
  if (!forceRefresh && cachedPremiumCourseIds && now < cachedPremiumCourseIdsExpiresAt) {
    return cachedPremiumCourseIds;
  }

  // Throttle database writes so GET requests never get blocked by sequential updateMany queries
  if (now - lastEnsurePremiumPublishSync > 10 * 60 * 1000) {
    lastEnsurePremiumPublishSync = now;
    void ensurePremiumLinkedCoursesPublished().catch((err) => {
      console.error("[resolvePublishedPremiumCourseIds] Background sync error:", err);
    });
  }

  const [allUniverses, publishedCourses] = await Promise.all([
    prisma.learningUniverse.findMany({
      select: { id: true, status: true, structuredData: true },
    }),
    prisma.course.findMany({
      where: { status: "published" },
      select: { id: true, price: true, aiContent: true },
    }),
  ]);

  const publishedUniverses = allUniverses.filter((u) => u.status === "published");

  const freeLuIds = new Set<string>();
  const freeLinkedCourseIds = new Set<string>();
  const premiumLuByLinkedCourse = new Map<string, { status: string }>();

  for (const universe of allUniverses) {
    const pt = inferProductType(universe.structuredData);
    if (isFreeLearningProduct(pt)) {
      if (universe.status === "published") freeLuIds.add(universe.id);
      const linked = readStructuredRecord(universe.structuredData).linkedCourseId;
      if (typeof linked === "string") freeLinkedCourseIds.add(linked);
    }
    if (pt === PRODUCT_TYPES.PREMIUM_COURSE || pt === PRODUCT_TYPES.LEARNING_UNIVERSE) {
      const linked = readStructuredRecord(universe.structuredData).linkedCourseId;
      if (typeof linked === "string") {
        premiumLuByLinkedCourse.set(linked, { status: universe.status });
      }
    }
  }

  const premiumIds = new Set<string>();

  for (const course of publishedCourses) {
    if (freeLinkedCourseIds.has(course.id)) continue;
    if (freeLuIds.has(course.id)) continue;

    const backingLu = publishedUniverses.find((u) => u.id === course.id);
    if (backingLu && isFreeLearningProduct(inferProductType(backingLu.structuredData))) continue;

    const luBacker = premiumLuByLinkedCourse.get(course.id);
    if (luBacker && luBacker.status !== "published") continue;

    let linkedLuId: string | undefined;
    if (course.aiContent) {
      try {
        const parsed = JSON.parse(course.aiContent) as {
          academicStudio?: { learningUniverseId?: string };
        };
        linkedLuId = parsed.academicStudio?.learningUniverseId;
      } catch {
        /* ignore */
      }
    }
    if (linkedLuId) {
      const lu = allUniverses.find((u) => u.id === linkedLuId);
      if (lu && isFreeLearningProduct(inferProductType(lu.structuredData))) continue;
      if (
        lu &&
        (inferProductType(lu.structuredData) === PRODUCT_TYPES.PREMIUM_COURSE ||
          inferProductType(lu.structuredData) === PRODUCT_TYPES.LEARNING_UNIVERSE) &&
        lu.status !== "published"
      ) {
        continue;
      }
    }

    const explicitlyPremium =
      luBacker?.status === "published" ||
      (linkedLuId
        ? allUniverses.some(
            (u) =>
              u.id === linkedLuId &&
              (inferProductType(u.structuredData) === PRODUCT_TYPES.PREMIUM_COURSE ||
                inferProductType(u.structuredData) === PRODUCT_TYPES.LEARNING_UNIVERSE) &&
              u.status === "published"
          )
        : false);

    // Free library resources (worksheets / standalone free downloads) remain in free library.
    // Standard published courses (free or paid) are discoverable in the course catalogue.
    const isFreeLibraryOnly =
      backingLu && isFreeLearningProduct(inferProductType(backingLu.structuredData));
    if (isFreeLibraryOnly) continue;

    // Only skip zero-priced course if it was specifically designated as a free library resource
    if (course.price <= 0 && !explicitlyPremium && (freeLinkedCourseIds.has(course.id) || freeLuIds.has(course.id))) {
      continue;
    }

    premiumIds.add(course.id);
  }

  const result = Array.from(premiumIds);
  cachedPremiumCourseIds = result;
  cachedFeaturedHomeCourseIds = null;
  cachedPremiumCourseIdsExpiresAt = now + 600 * 1000; // 600s TTL (invalidated on publish/save)
  return result;
}

/** Course IDs flagged for homepage featured section (premium only, published LU). */
export async function resolveFeaturedHomePremiumCourseIds(precomputedPremiumIds?: string[]): Promise<string[]> {
  if (!precomputedPremiumIds && cachedFeaturedHomeCourseIds && Date.now() < cachedPremiumCourseIdsExpiresAt) {
    return cachedFeaturedHomeCourseIds;
  }
  const premiumIds = new Set(precomputedPremiumIds ?? (await resolvePublishedPremiumCourseIds()));
  if (cachedFeaturedHomeCourseIds && Date.now() < cachedPremiumCourseIdsExpiresAt) {
    return cachedFeaturedHomeCourseIds;
  }
  const universes = await prisma.learningUniverse.findMany({
    where: { status: "published" },
    select: { id: true, structuredData: true },
  });

  const featuredUniverseIds = new Set<string>();
  const featured: string[] = [];
  const added = new Set<string>();

  for (const u of universes) {
    if (!hasCatalogVisibility(u.structuredData, CATALOG_VISIBILITY.FEATURED_HOME)) continue;
    const pt = inferProductType(u.structuredData);
    if (pt !== PRODUCT_TYPES.PREMIUM_COURSE && pt !== PRODUCT_TYPES.LEARNING_UNIVERSE) continue;
    featuredUniverseIds.add(u.id);
    const linked = readStructuredRecord(u.structuredData).linkedCourseId;
    if (typeof linked === "string" && premiumIds.has(linked) && !added.has(linked)) {
      featured.push(linked);
      added.add(linked);
    }
  }

  // Also match any course in premiumIds whose aiContent links to a featured published universe
  if (featuredUniverseIds.size > 0) {
    const unlinkedPremiumIds = Array.from(premiumIds).filter((id) => !added.has(id));
    if (unlinkedPremiumIds.length > 0) {
      const coursesWithAi = await prisma.course.findMany({
        where: { id: { in: unlinkedPremiumIds }, aiContent: { not: null } },
        select: { id: true, aiContent: true },
      });
      for (const c of coursesWithAi) {
        if (!c.aiContent) continue;
        try {
          const parsed = JSON.parse(c.aiContent) as {
            academicStudio?: { learningUniverseId?: string };
            learningUniverseId?: string;
          };
          const luId = parsed.academicStudio?.learningUniverseId || parsed.learningUniverseId;
          if (luId && featuredUniverseIds.has(luId) && !added.has(c.id)) {
            featured.push(c.id);
            added.add(c.id);
          }
        } catch {
          /* ignore */
        }
      }
    }
  }

  cachedFeaturedHomeCourseIds = featured;
  if (!cachedPremiumCourseIdsExpiresAt) {
    cachedPremiumCourseIdsExpiresAt = Date.now() + 600 * 1000;
  }
  return featured;
}

/** Card image — instructor banner always wins over DSL thumbnail. */
export function resolveProductCardImage(bannerUrl?: string | null, thumbnail?: string | null): string | undefined {
  return bannerUrl || thumbnail || undefined;
}
