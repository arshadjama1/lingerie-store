"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import type { FieldErrors } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  Globe,
  ImageIcon,
  Loader2,
  Palette,
  Plus,
  Star,
  Trash2,
  UploadCloud,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import * as z from "zod";

import { calcDiscount, slugify } from "@/lib/utils";

const variantSchema = z
  .object({
    id: z.string().optional(),
    sku: z.string().min(1, "SKU is required"),
    size: z.string().min(1, "Size is required"),
    colorName: z.string().min(1, "Color name is required"),
    colorHex: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Must be valid hex code (e.g. #000000)"),
    price: z.number().min(0, "Price must be ≥ 0"),
    mrp: z.number().min(0, "MRP must be ≥ 0"),
    weightInGrams: z.number().min(0).optional(),
    stockQuantity: z.number().int().min(0, "Stock must be ≥ 0"),
    lowStockAlert: z.number().int().min(0).optional(),
    isActive: z.boolean(),
  })
  .refine((data) => data.price <= data.mrp, {
    message: "Price cannot exceed MRP",
    path: ["price"],
  });

const imageSchema = z.object({
  id: z.string().optional(),
  url: z.string().min(1),
  storagePath: z.string().nullable().optional(),
  altText: z.string().optional(),
  isPrimary: z.boolean(),
  sortOrder: z.number().int(),
  variantId: z.string().nullable().optional(),
  variantColor: z.string().nullable().optional(),
});

const productSchema = z
  .object({
    name: z.string().min(1, "Product name is required"),
    slug: z
      .string()
      .min(1, "Slug is required")
      .regex(
        /^[a-z0-9-]+$/,
        "Slug may only contain lowercase letters, numbers, and hyphens"
      ),
    description: z.string().optional(),
    categoryId: z.string().min(1, "Please select a category"),
    brandId: z.string().optional(),
    hsnCode: z.string().optional(),
    tags: z.string().optional(),
    isActive: z.boolean(),
    isFeatured: z.boolean(),
    metaTitle: z.string().max(255).optional(),
    metaDescription: z.string().optional(),
    variants: z.array(variantSchema).min(1, "At least one variant is required"),
    images: z.array(imageSchema),
  })
  .superRefine((data, ctx) => {
    const seenSkus = new Map<string, number>();
    data.variants.forEach((v, idx) => {
      const normalized = v.sku.trim().toUpperCase();
      if (!normalized) return;
      const prevIdx = seenSkus.get(normalized);
      if (prevIdx !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Duplicate SKU",
          path: ["variants", idx, "sku"],
        });
      } else {
        seenSkus.set(normalized, idx);
      }
    });
  });

type ProductFormValues = z.infer<typeof productSchema>;

interface CategoryOption {
  id: string;
  name: string;
  path?: string;
}

interface BrandOption {
  id: string;
  name: string;
}

interface AdminProductFormProps {
  mode: "create" | "edit";
  initialData?: Record<string, unknown> & {
    id?: string;
    createdAt?: Date | string;
    updatedAt?: Date | string;
  };
  categories: CategoryOption[];
  brands: BrandOption[];
}

const inputCls =
  "w-full rounded-none border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#3d0a20] focus:ring-1 focus:ring-[#3d0a20] focus:outline-none transition-colors";
const labelCls =
  "block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5";

const SIZE_PRESETS = [
  { label: "Bra B-Cup (32B–38B)", sizes: ["32B", "34B", "36B", "38B"] },
  { label: "Bra C-Cup (32C–38C)", sizes: ["32C", "34C", "36C", "38C"] },
  { label: "Bra D-Cup (32D–38D)", sizes: ["32D", "34D", "36D", "38D"] },
  { label: "Apparel (XS–XXL)", sizes: ["XS", "S", "M", "L", "XL", "XXL"] },
  { label: "Apparel (S–XL)", sizes: ["S", "M", "L", "XL"] },
  { label: "Free Size", sizes: ["Free Size"] },
];

const COLOR_PRESETS = [
  { name: "Black", hex: "#000000" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Skin", hex: "#E5C2A3" },
  { name: "Beige", hex: "#D8B894" },
  { name: "Maroon", hex: "#800000" },
  { name: "Red", hex: "#C41E3A" },
  { name: "Navy", hex: "#1B2A4A" },
  { name: "Rani Pink", hex: "#C71585" },
  { name: "Peach", hex: "#FFCBA4" },
  { name: "Wine", hex: "#722F37" },
  { name: "Grey", hex: "#808080" },
  { name: "Teal", hex: "#008080" },
];

function buildUniqueSku(
  baseSlug: string,
  colorName: string,
  size: string,
  usedSkus: Set<string>
): string {
  const slugPart = (baseSlug || "PROD")
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 10);
  const colorClean = (colorName || "COLOR")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const sizeClean = (size || "STD").toUpperCase().replace(/[^A-Z0-9]/g, "");

  const shortCandidate = `${slugPart}-${colorClean.slice(0, 4)}-${sizeClean}`;
  if (!usedSkus.has(shortCandidate)) {
    usedSkus.add(shortCandidate);
    return shortCandidate;
  }

  const longerCandidate = `${slugPart}-${colorClean.slice(0, 8)}-${sizeClean}`;
  if (!usedSkus.has(longerCandidate)) {
    usedSkus.add(longerCandidate);
    return longerCandidate;
  }

  let suffix = 2;
  while (usedSkus.has(`${longerCandidate}-${suffix}`)) {
    suffix++;
  }
  const uniqueCandidate = `${longerCandidate}-${suffix}`;
  usedSkus.add(uniqueCandidate);
  return uniqueCandidate;
}

export function AdminProductForm({
  mode,
  initialData,
  categories,
  brands,
}: AdminProductFormProps) {
  const router = useRouter();
  const submitLockRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [tagList, setTagList] = useState<string[]>(() => {
    const rawTags =
      typeof initialData?.tags === "string" && initialData.tags
        ? initialData.tags.split(",")
        : Array.isArray(initialData?.tags)
          ? (initialData.tags as string[])
          : [];
    return Array.from(
      new Set(rawTags.map((t) => String(t).trim()).filter(Boolean))
    );
  });
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [customSizesInput, setCustomSizesInput] = useState("");
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [selectedPresetColors, setSelectedPresetColors] = useState<string[]>(
    []
  );
  const [customColorName, setCustomColorName] = useState("");
  const [customColorHex, setCustomColorHex] = useState("#3d0a20");
  const [uploadTargetColor, setUploadTargetColor] = useState("");
  const [imageColorFilter, setImageColorFilter] = useState("__all__");
  const [isDraggingImages, setIsDraggingImages] = useState(false);

  const resolvedDefaultValues: ProductFormValues = (() => {
    if (!initialData) {
      return {
        name: "",
        slug: "",
        description: "",
        categoryId: "",
        brandId: "",
        hsnCode: "",
        tags: "",
        isActive: true,
        isFeatured: false,
        metaTitle: "",
        metaDescription: "",
        variants: [
          {
            sku: "",
            size: "",
            colorName: "Black",
            colorHex: "#000000",
            price: 0,
            mrp: 0,
            weightInGrams: 100,
            stockQuantity: 10,
            lowStockAlert: 5,
            isActive: true,
          },
        ],
        images: [],
      };
    }

    const base = initialData as unknown as ProductFormValues;
    const variantColorById = new Map<string, string>();
    for (const v of base.variants ?? []) {
      if (v.id && v.colorName) {
        variantColorById.set(v.id, v.colorName);
      }
    }

    return {
      ...base,
      images: (base.images ?? []).map((img) => ({
        ...img,
        variantColor:
          img.variantColor ??
          (img.variantId
            ? (variantColorById.get(img.variantId) ?? null)
            : null),
      })),
    };
  })();

  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: resolvedDefaultValues,
  });

  const {
    fields: variantFields,
    append: appendVariant,
    remove: removeVariant,
  } = useFieldArray({
    control,
    name: "variants",
  });

  const {
    fields: imageFields,
    append: appendImage,
    remove: removeImage,
    move: moveImage,
  } = useFieldArray({
    control,
    name: "images",
  });

  const watchName = watch("name");
  const watchSlug = watch("slug");
  const watchVariants = watch("variants");
  const watchImages = watch("images");
  const watchIsActive = watch("isActive");
  const watchMetaTitle = watch("metaTitle");
  const watchMetaDesc = watch("metaDescription");

  // Keep hidden tags field updated with tagList
  useEffect(() => {
    setValue("tags", tagList.join(", "));
  }, [tagList, setValue]);

  const onNameBlur = () => {
    if (watchName && !watchSlug) {
      setValue("slug", slugify(watchName), { shouldValidate: true });
    }
  };

  const handleAddTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const val = tagInput.trim().replace(/^,+|,+$/g, "");
      if (val && !tagList.includes(val)) {
        setTagList([...tagList, val]);
        setTagInput("");
      }
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTagList(tagList.filter((t) => t !== tagToRemove));
  };

  const handleAutoGenerateSkus = () => {
    const baseSlug = watchSlug || slugify(watchName || "PROD");
    const current = watchVariants || [];
    const usedSkus = new Set<string>(
      current
        .map((v) => v.sku?.trim().toUpperCase())
        .filter((s): s is string => !!s)
    );

    const updatedVariants = current.map((v) => {
      if (v.sku?.trim()) return v;
      return {
        ...v,
        sku: buildUniqueSku(
          baseSlug,
          v.colorName || "COLOR",
          v.size || "STD",
          usedSkus
        ),
      };
    });
    setValue("variants", updatedVariants, { shouldValidate: true });
    toast.success("Generated SKUs for variants with missing SKU");
  };

  const handleApplySizes = (sizes: string[]) => {
    if (!sizes.length) return;

    const currentVariants = watchVariants || [];
    const baseVariant = currentVariants[0] || {
      price: 0,
      mrp: 0,
      colorName: "Black",
      colorHex: "#000000",
      weightInGrams: 100,
      stockQuantity: 10,
      lowStockAlert: 5,
      isActive: true,
    };

    const baseSlug = watchSlug || slugify(watchName || "PROD");
    const usedSkus = new Set<string>(
      currentVariants
        .map((v) => v.sku?.trim().toUpperCase())
        .filter((s): s is string => !!s)
    );

    // If currently only 1 unsaved variant with empty SKU and empty size, replace it
    const isDefaultSingle =
      currentVariants.length === 1 &&
      (!currentVariants[0].sku || currentVariants[0].sku.trim() === "") &&
      (!currentVariants[0].size || currentVariants[0].size.trim() === "") &&
      !currentVariants[0].id;

    let newVariants: typeof currentVariants = [];

    if (isDefaultSingle) {
      usedSkus.clear();
      newVariants = sizes.map((size) => ({
        ...baseVariant,
        size,
        sku: buildUniqueSku(
          baseSlug,
          baseVariant.colorName || "COLOR",
          size,
          usedSkus
        ),
      }));
    } else {
      // Group existing color -> sample variant + existing sizes per color
      const colorGroups = new Map<
        string,
        { sample: (typeof currentVariants)[number]; sizes: Set<string> }
      >();
      for (const v of currentVariants) {
        const colorKey = (v.colorName || "Black").trim().toLowerCase();
        const existing = colorGroups.get(colorKey);
        if (existing) {
          if (v.size?.trim()) {
            existing.sizes.add(v.size.trim().toUpperCase());
          }
        } else {
          const sizeSet = new Set<string>();
          if (v.size?.trim()) {
            sizeSet.add(v.size.trim().toUpperCase());
          }
          colorGroups.set(colorKey, { sample: v, sizes: sizeSet });
        }
      }

      const addedVariants: typeof currentVariants = [];
      for (const {
        sample,
        sizes: existingColorSizes,
      } of colorGroups.values()) {
        for (const size of sizes) {
          if (!existingColorSizes.has(size.trim().toUpperCase())) {
            addedVariants.push({
              ...sample,
              id: undefined,
              size,
              sku: buildUniqueSku(
                baseSlug,
                sample.colorName || "COLOR",
                size,
                usedSkus
              ),
            });
          }
        }
      }

      if (addedVariants.length === 0) {
        toast.info("All existing colors already have these sizes");
        return;
      }

      // Drop any unsaved blank-size placeholder rows before appending preset sizes
      const cleanedExisting = currentVariants.filter(
        (v) => v.id || v.size?.trim() || v.sku?.trim()
      );
      newVariants = [...cleanedExisting, ...addedVariants];
    }

    setValue("variants", newVariants, { shouldValidate: true });
    setShowPresetPicker(false);
    toast.success(
      `Applied sizes across colors (${newVariants.length} total variants)`
    );
  };

  const handleAddColors = (colorsToAdd: { name: string; hex: string }[]) => {
    const cleanedColors = colorsToAdd
      .map((c) => ({ name: c.name.trim(), hex: c.hex || "#000000" }))
      .filter((c) => c.name.length > 0);

    if (cleanedColors.length === 0) {
      toast.error("Please select or enter at least one color");
      return;
    }

    const currentVariants = watchVariants || [];
    const baseVariant = currentVariants[0] || {
      price: 0,
      mrp: 0,
      colorName: "Black",
      colorHex: "#000000",
      weightInGrams: 100,
      stockQuantity: 10,
      lowStockAlert: 5,
      isActive: true,
    };

    const existingColorKeys = new Set(
      currentVariants.map((v) => (v.colorName || "").trim().toLowerCase())
    );

    const uniqueNewColors: { name: string; hex: string }[] = [];
    for (const c of cleanedColors) {
      const key = c.name.toLowerCase();
      if (!existingColorKeys.has(key)) {
        existingColorKeys.add(key);
        uniqueNewColors.push(c);
      }
    }

    if (uniqueNewColors.length === 0) {
      toast.info("All selected colors are already added");
      return;
    }

    // Collect distinct non-empty sizes currently configured; fallback to ["Free Size"]
    const sizeTemplate: string[] = [];
    const seenSizes = new Set<string>();
    for (const v of currentVariants) {
      const s = (v.size || "").trim();
      if (s && !seenSizes.has(s.toUpperCase())) {
        seenSizes.add(s.toUpperCase());
        sizeTemplate.push(s);
      }
    }
    const targetSizes = sizeTemplate.length > 0 ? sizeTemplate : ["Free Size"];

    const baseSlug = watchSlug || slugify(watchName || "PROD");
    const usedSkus = new Set<string>(
      currentVariants
        .map((v) => v.sku?.trim().toUpperCase())
        .filter((s): s is string => !!s)
    );

    const addedVariants: typeof currentVariants = [];
    for (const color of uniqueNewColors) {
      for (const size of targetSizes) {
        addedVariants.push({
          ...baseVariant,
          id: undefined,
          colorName: color.name,
          colorHex: color.hex,
          size,
          sku: buildUniqueSku(baseSlug, color.name, size, usedSkus),
        });
      }
    }

    setValue("variants", [...currentVariants, ...addedVariants], {
      shouldValidate: true,
    });
    setSelectedPresetColors([]);
    setCustomColorName("");
    setShowColorPicker(false);
    toast.success(
      `Added ${uniqueNewColors.length} color(s) across ${targetSizes.length} size(s)`
    );
  };

  const buildColorMaps = () => {
    const colorOptions: {
      label: string;
      colorHex: string;
      variantId: string | null;
    }[] = [];
    const seenColors = new Set<string>();
    const variantIdToColor = new Map<string, string>();
    // Prefer active variants first so newly linked images match active storefront cards
    const orderedVariants = [...(watchVariants ?? [])].sort(
      (a, b) => Number(Boolean(b.isActive)) - Number(Boolean(a.isActive))
    );

    for (const v of orderedVariants) {
      const trimmed = (v.colorName || "").trim();
      if (!trimmed) continue;
      if (v.id) {
        variantIdToColor.set(v.id, trimmed);
      }
      const key = trimmed.toLowerCase();
      if (!seenColors.has(key)) {
        seenColors.add(key);
        colorOptions.push({
          label: trimmed,
          colorHex: v.colorHex || "#000000",
          variantId: v.id || null,
        });
      }
    }

    return { colorOptions, variantIdToColor };
  };

  const getImageColorInfo = (
    img: { variantId?: string | null; variantColor?: string | null },
    colorMaps = buildColorMaps()
  ) => {
    const rawColor =
      (img.variantId
        ? colorMaps.variantIdToColor.get(img.variantId)
        : undefined) ||
      img.variantColor?.trim() ||
      "";
    const matchedOption = colorMaps.colorOptions.find(
      (co) => co.label.toLowerCase() === rawColor.toLowerCase()
    );
    return {
      matchedOption,
      scopeKey: matchedOption ? matchedOption.label.toLowerCase() : "",
    };
  };

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;

    try {
      setUploadingImages(true);
      const productId = initialData?.id || "temp";
      const validFiles: File[] = [];

      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} exceeds 10MB limit`);
        } else {
          validFiles.push(file);
        }
      }

      if (validFiles.length === 0) return;

      const results: {
        url: string;
        storagePath: string;
      }[] = [];
      let failedCount = 0;

      // Upload up to 3 images concurrently so uploading all colors at once is fast
      const CONCURRENCY = 3;
      for (let start = 0; start < validFiles.length; start += CONCURRENCY) {
        const batch = validFiles.slice(start, start + CONCURRENCY);
        const batchResults = await Promise.allSettled(
          batch.map(async (file) => {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("productId", productId as string);

            const res = await fetch("/api/admin/products/images/upload", {
              method: "POST",
              body: formData,
            });

            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(
                err.error ||
                  `Failed to upload ${file.name} (HTTP ${res.status})`
              );
            }

            return (await res.json()) as { url: string; storagePath: string };
          })
        );

        for (const r of batchResults) {
          if (r.status === "fulfilled") {
            results.push(r.value);
          } else {
            failedCount++;
            toast.error(
              r.reason instanceof Error
                ? r.reason.message
                : "Failed to upload image"
            );
          }
        }
      }

      const colorMaps = buildColorMaps();
      const targetOption = uploadTargetColor
        ? colorMaps.colorOptions.find(
            (co) => co.label.toLowerCase() === uploadTargetColor.toLowerCase()
          )
        : undefined;
      const targetScope = targetOption ? targetOption.label.toLowerCase() : "";

      const existingImages = watch("images") || [];
      let hasCoverInScope = existingImages.some(
        (img) =>
          img.isPrimary &&
          getImageColorInfo(img, colorMaps).scopeKey === targetScope
      );

      results.forEach((data, idx) => {
        const makePrimary = !hasCoverInScope && idx === 0;
        if (makePrimary) hasCoverInScope = true;
        appendImage({
          url: data.url,
          storagePath: data.storagePath,
          altText: targetOption
            ? `${watchName || ""} - ${targetOption.label}`.trim()
            : watchName || "",
          isPrimary: makePrimary,
          sortOrder: existingImages.length + idx,
          variantId: targetOption?.variantId ?? null,
          variantColor: targetOption?.label ?? null,
        });
      });

      if (
        results.length > 0 &&
        imageColorFilter !== "__all__" &&
        imageColorFilter !== (targetScope || "__shared__")
      ) {
        setImageColorFilter(targetScope || "__shared__");
      }

      if (results.length > 0 && failedCount === 0) {
        toast.success(
          targetOption
            ? `${results.length} image(s) uploaded to ${targetOption.label}`
            : `${results.length} image(s) uploaded successfully`
        );
      } else if (results.length > 0) {
        toast.warning(
          `Uploaded ${results.length} image(s), ${failedCount} failed`
        );
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to upload images";
      toast.error(message);
    } finally {
      setUploadingImages(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    try {
      await uploadFiles(files);
    } finally {
      if (e.target) e.target.value = "";
    }
  };

  const setPrimaryImage = (index: number) => {
    const images = watch("images") || [];
    const targetImg = images[index];
    if (!targetImg) return;

    const colorMaps = buildColorMaps();
    const { matchedOption, scopeKey } = getImageColorInfo(targetImg, colorMaps);

    // Only update isPrimary within the same color scope so every color keeps its own cover
    images.forEach((img, i) => {
      if (getImageColorInfo(img, colorMaps).scopeKey === scopeKey) {
        setValue(`images.${i}.isPrimary`, i === index);
      }
    });

    toast.success(
      matchedOption
        ? `Primary cover updated for ${matchedOption.label}`
        : "Shared primary cover updated"
    );
  };

  const handleImageColorChange = (index: number, nextColorLabel: string) => {
    const images = watch("images") || [];
    const currentImg = images[index];
    if (!currentImg) return;

    const colorMaps = buildColorMaps();
    const prevScope = getImageColorInfo(currentImg, colorMaps).scopeKey;
    const chosen = colorMaps.colorOptions.find(
      (co) => co.label === nextColorLabel
    );
    const nextScope = chosen ? chosen.label.toLowerCase() : "";

    setValue(`images.${index}.variantColor`, chosen ? chosen.label : null);
    setValue(`images.${index}.variantId`, chosen ? chosen.variantId : null);

    if (prevScope === nextScope) return;

    // If this image was the previous group's cover, promote the next remaining image in prevScope
    if (currentImg.isPrimary) {
      const replacementIdx = images.findIndex(
        (img, i) =>
          i !== index &&
          getImageColorInfo(img, colorMaps).scopeKey === prevScope
      );
      if (replacementIdx !== -1) {
        setValue(`images.${replacementIdx}.isPrimary`, true);
      }
    }

    // Ensure the target group has exactly one cover image
    const targetAlreadyHasCover = images.some(
      (img, i) =>
        i !== index &&
        img.isPrimary &&
        getImageColorInfo(img, colorMaps).scopeKey === nextScope
    );
    setValue(`images.${index}.isPrimary`, !targetAlreadyHasCover);
  };

  const handleRemoveImage = (index: number) => {
    const images = watch("images") || [];
    const targetImg = images[index];
    if (!targetImg) return;

    const colorMaps = buildColorMaps();
    const removedWasPrimary = Boolean(targetImg.isPrimary);
    const scopeKey = getImageColorInfo(targetImg, colorMaps).scopeKey;

    removeImage(index);

    if (removedWasPrimary) {
      const remaining = images.filter((_, i) => i !== index);
      const nextInScopeIdx = remaining.findIndex(
        (img) => getImageColorInfo(img, colorMaps).scopeKey === scopeKey
      );
      if (nextInScopeIdx !== -1) {
        setValue(`images.${nextInScopeIdx}.isPrimary`, true);
      }
    }
  };

  const reportFormError = (message: string) => {
    setSubmitError(message);
    toast.error(message);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const onInvalid = (formErrors: FieldErrors<ProductFormValues>) => {
    if (formErrors.name?.message) {
      reportFormError(formErrors.name.message);
      return;
    }
    if (formErrors.slug?.message) {
      reportFormError(formErrors.slug.message);
      return;
    }
    if (formErrors.categoryId?.message) {
      reportFormError(formErrors.categoryId.message);
      return;
    }
    if (formErrors.variants?.message) {
      reportFormError(formErrors.variants.message);
      return;
    }
    if (Array.isArray(formErrors.variants)) {
      const idx = formErrors.variants.findIndex(Boolean);
      if (idx !== -1) {
        const rowErr = formErrors.variants[idx];
        const firstFieldErr =
          rowErr?.sku?.message ||
          rowErr?.size?.message ||
          rowErr?.colorName?.message ||
          rowErr?.colorHex?.message ||
          rowErr?.price?.message ||
          rowErr?.mrp?.message ||
          rowErr?.stockQuantity?.message ||
          "Please check variant fields";
        reportFormError(`Variant #${idx + 1}: ${firstFieldErr}`);
        return;
      }
    }
    reportFormError(
      "Please fix the highlighted validation errors before saving."
    );
  };

  const onSubmit = async (data: ProductFormValues) => {
    if (submitLockRef.current || isRedirecting) return;
    submitLockRef.current = true;
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const variantColorById = new Map<string, string>();
      for (const v of data.variants) {
        if (v.id && v.colorName) {
          variantColorById.set(v.id, v.colorName.trim());
        }
      }

      const payload = {
        ...data,
        description: data.description?.trim() || null,
        brandId: data.brandId?.trim() || null,
        hsnCode: data.hsnCode?.trim() || null,
        tags: tagList,
        metaDesc: data.metaDescription?.trim() || null,
        metaTitle: data.metaTitle?.trim() || null,
        variants: data.variants.map((v, idx) => ({
          ...v,
          id: v.id || undefined,
          sku: v.sku.trim(),
          size: v.size.trim(),
          colorName: v.colorName.trim(),
          color: v.colorName.trim(),
          weightGrams:
            v.weightInGrams && v.weightInGrams > 0 ? v.weightInGrams : 100,
          stock: v.stockQuantity,
          lowStockAlert: v.lowStockAlert ?? 5,
          sortOrder: idx,
        })),
        images: data.images.map((img, idx) => {
          const resolvedColor =
            (img.variantId ? variantColorById.get(img.variantId) : undefined) ||
            img.variantColor?.trim() ||
            null;
          return {
            ...img,
            id: img.id || undefined,
            alt: img.altText?.trim() || null,
            sortOrder: idx,
            variantId: img.variantId || null,
            variantColor: resolvedColor,
          };
        }),
      };

      const url =
        mode === "create"
          ? "/api/admin/products"
          : `/api/admin/products/${initialData?.id}`;
      const method = mode === "create" ? "POST" : "PUT";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) {
          throw new Error(
            "Your admin session expired. Please sign in again in another tab and retry — your form entries are still preserved."
          );
        }
        throw new Error(
          err.error || `Failed to save product (HTTP ${res.status})`
        );
      }

      // Keep the button locked in a Redirecting state so rapid clicks during
      // Next.js App Router navigation cannot fire a duplicate POST/PUT.
      setIsRedirecting(true);
      setIsSubmitting(false);
      toast.success(
        mode === "create"
          ? "Product created successfully!"
          : "Product updated successfully!"
      );
      router.push("/admin/products");
      router.refresh();
    } catch (error: unknown) {
      submitLockRef.current = false;
      setIsSubmitting(false);
      const message =
        error instanceof Error ? error.message : "Something went wrong";
      reportFormError(message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-6">
      {/* Sticky Action Bar */}
      <div className="sticky top-0 z-20 flex flex-col gap-3 border-b border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/products"
            className="flex h-8 w-8 items-center justify-center border border-gray-200 bg-white text-gray-500 transition-colors hover:border-gray-400 hover:text-gray-900"
            title="Back to products list"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">
                {mode === "create"
                  ? "New Product"
                  : watchName || "Edit Product"}
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-none border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                  watchIsActive
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-gray-200 bg-gray-100 text-gray-500"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    watchIsActive ? "bg-emerald-500" : "bg-gray-400"
                  }`}
                />
                {watchIsActive ? "Active" : "Draft"}
              </span>
            </div>
            {watchSlug && (
              <p className="font-mono text-xs text-gray-400">/p/{watchSlug}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === "edit" && watchSlug && (
            <Link
              href={`/p/${watchSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition-colors hover:border-gray-400 hover:text-gray-900"
              title="Preview on storefront"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>View in Store</span>
            </Link>
          )}

          <Link
            href="/admin/products"
            className="border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={isSubmitting || isRedirecting || uploadingImages}
            className="inline-flex items-center gap-2 border border-[#3d0a20] bg-[#3d0a20] px-5 py-2 text-xs font-semibold tracking-wider text-white uppercase transition-colors hover:bg-[#5c1130] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{mode === "create" ? "Publishing..." : "Saving..."}</span>
              </>
            ) : isRedirecting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Redirecting...</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>
                  {mode === "create" ? "Publish Product" : "Save Changes"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-bold text-red-900">
                Could not {mode === "create" ? "publish" : "save"} product
              </p>
              <p className="mt-0.5 text-red-700">{submitError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmitError(null)}
            className="text-red-500 hover:text-red-800"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column (Primary Content) */}
        <div className="space-y-6 lg:col-span-8">
          {/* Section: General Details */}
          <div className="border border-gray-200 bg-white p-6 shadow-2xs">
            <h2 className="mb-4 text-sm font-bold tracking-wider text-gray-900 uppercase">
              General Details
            </h2>

            <div className="space-y-4">
              <div>
                <label className={labelCls}>
                  Product Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  {...register("name")}
                  onBlur={onNameBlur}
                  placeholder="e.g. Silk Luxe Plunge Bralette"
                  className={inputCls}
                />
                {errors.name && (
                  <p className="mt-1 text-xs text-red-500">
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label className={labelCls}>
                  Handle / URL Slug <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="shrink-0 border border-r-0 border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-500">
                    /p/
                  </span>
                  <input
                    type="text"
                    {...register("slug")}
                    placeholder="silk-luxe-plunge-bralette"
                    className={`${inputCls} font-mono text-xs`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (watchName) {
                        setValue("slug", slugify(watchName), {
                          shouldValidate: true,
                        });
                        toast.success("Slug generated from title");
                      }
                    }}
                    className="shrink-0 border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                    title="Generate from name"
                  >
                    Auto
                  </button>
                </div>
                {errors.slug && (
                  <p className="mt-1 text-xs text-red-500">
                    {errors.slug.message}
                  </p>
                )}
              </div>

              <div>
                <label className={labelCls}>Description</label>
                <textarea
                  {...register("description")}
                  rows={5}
                  placeholder="Describe material composition, lace details, wire type, clasp closures, and care instructions..."
                  className={inputCls}
                />
                <p className="mt-1 text-[11px] text-gray-400">
                  Comprehensive descriptions help customers choose the right fit
                  and improve SEO rankings.
                </p>
              </div>
            </div>
          </div>

          {/* Section: Media Gallery */}
          {(() => {
            const colorMaps = buildColorMaps();
            const { colorOptions } = colorMaps;
            const imagesList = watchImages ?? [];

            const countsByScope = new Map<string, number>();
            const hasCoverByScope = new Map<string, boolean>();
            for (const img of imagesList) {
              const { scopeKey } = getImageColorInfo(img, colorMaps);
              const filterKey = scopeKey || "__shared__";
              countsByScope.set(
                filterKey,
                (countsByScope.get(filterKey) ?? 0) + 1
              );
              if (img.isPrimary) {
                hasCoverByScope.set(filterKey, true);
              }
            }

            const validFilter =
              imageColorFilter === "__all__" ||
              imageColorFilter === "__shared__" ||
              colorOptions.some(
                (co) => co.label.toLowerCase() === imageColorFilter
              );
            const activeFilter = validFilter ? imageColorFilter : "__all__";

            const visibleIndices = imageFields
              .map((_, idx) => idx)
              .filter((idx) => {
                if (activeFilter === "__all__") return true;
                const { scopeKey } = getImageColorInfo(
                  imagesList[idx] ?? {},
                  colorMaps
                );
                return (scopeKey || "__shared__") === activeFilter;
              });

            const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
              e.preventDefault();
              setIsDraggingImages(false);
              if (uploadingImages) return;
              const droppedFiles = Array.from(
                e.dataTransfer.files || []
              ).filter(
                (f) =>
                  f.type.startsWith("image/") ||
                  /\.(jpe?g|png|webp|avif)$/i.test(f.name)
              );
              await uploadFiles(droppedFiles);
            };

            return (
              <div
                className={`border bg-white p-6 shadow-2xs transition-colors ${
                  isDraggingImages
                    ? "border-[#3d0a20] ring-2 ring-[#3d0a20]/20"
                    : "border-gray-200"
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isDraggingImages) setIsDraggingImages(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsDraggingImages(false);
                  }
                }}
                onDrop={handleDrop}
              >
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-bold tracking-wider text-gray-900 uppercase">
                      Media & Product Images
                    </h2>
                    <p className="text-xs text-gray-500">
                      Each colour can have its own Primary Cover. Upload to
                      Supabase Storage (`surekh-assets`) and assign per colour.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {colorOptions.length > 0 && (
                      <select
                        value={
                          colorOptions.some(
                            (c) => c.label === uploadTargetColor
                          )
                            ? uploadTargetColor
                            : ""
                        }
                        onChange={(e) => setUploadTargetColor(e.target.value)}
                        className="border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-700 focus:border-[#3d0a20] focus:outline-none"
                        title="Target colour for newly uploaded images"
                        disabled={uploadingImages}
                      >
                        <option value="">Upload as: Shared (All colors)</option>
                        {colorOptions.map((co) => (
                          <option key={co.label} value={co.label}>
                            Upload to: {co.label}
                          </option>
                        ))}
                      </select>
                    )}

                    <label
                      htmlFor="image-upload"
                      className={`inline-flex cursor-pointer items-center gap-2 border border-[#3d0a20] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#3d0a20] transition-colors hover:bg-gray-50 ${
                        uploadingImages ? "pointer-events-none opacity-50" : ""
                      }`}
                    >
                      {uploadingImages ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="h-3.5 w-3.5" />
                          <span>Add Images</span>
                        </>
                      )}
                    </label>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      id="image-upload"
                      className="hidden"
                      onChange={handleImageUpload}
                      disabled={uploadingImages}
                    />
                  </div>
                </div>

                {(imageFields.length > 0 || colorOptions.length > 1) && (
                  <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-gray-100 pb-3">
                    <button
                      type="button"
                      onClick={() => setImageColorFilter("__all__")}
                      className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors ${
                        activeFilter === "__all__"
                          ? "border-[#3d0a20] bg-[#3d0a20] text-white"
                          : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      <span>All ({imageFields.length})</span>
                    </button>

                    {(countsByScope.get("__shared__") ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setImageColorFilter("__shared__")}
                        className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors ${
                          activeFilter === "__shared__"
                            ? "border-[#3d0a20] bg-[#3d0a20] text-white"
                            : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        <span>
                          Shared ({countsByScope.get("__shared__") ?? 0})
                        </span>
                      </button>
                    )}

                    {colorOptions.map((co) => {
                      const key = co.label.toLowerCase();
                      const count = countsByScope.get(key) ?? 0;
                      const hasCover = hasCoverByScope.get(key) ?? false;
                      const isSelected = activeFilter === key;
                      return (
                        <button
                          key={co.label}
                          type="button"
                          onClick={() => setImageColorFilter(key)}
                          className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors ${
                            isSelected
                              ? "border-[#3d0a20] bg-[#3d0a20] text-white"
                              : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"
                          }`}
                          title={
                            count === 0
                              ? `${co.label}: no images assigned yet`
                              : hasCover
                                ? `${co.label}: ${count} image(s), cover set`
                                : `${co.label}: ${count} image(s), missing cover`
                          }
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-gray-300"
                            style={{ backgroundColor: co.colorHex }}
                          />
                          <span>
                            {co.label} ({count})
                          </span>
                          {hasCover && (
                            <Star
                              className={`h-2.5 w-2.5 ${
                                isSelected
                                  ? "fill-white text-white"
                                  : "fill-amber-500 text-amber-500"
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {imageFields.length === 0 ? (
                  <label
                    htmlFor="image-upload"
                    className={`flex cursor-pointer flex-col items-center justify-center border-2 border-dashed py-12 text-center transition-colors ${
                      isDraggingImages
                        ? "border-[#3d0a20] bg-[#3d0a20]/5"
                        : "border-gray-200 bg-gray-50/50 hover:border-[#3d0a20] hover:bg-gray-50"
                    }`}
                  >
                    <ImageIcon className="h-10 w-10 text-gray-400" />
                    <p className="mt-2 text-sm font-semibold text-gray-900">
                      Click to browse or drop images here
                    </p>
                    <p className="mt-1 text-xs text-gray-400">
                      Supports JPEG, PNG, WebP, AVIF up to 10MB each
                    </p>
                  </label>
                ) : visibleIndices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center border border-dashed border-gray-200 bg-gray-50/50 py-10 text-center">
                    <p className="text-xs font-medium text-gray-600">
                      No images assigned to this colour filter yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setImageColorFilter("__all__")}
                      className="mt-2 text-xs font-semibold text-[#3d0a20] hover:underline"
                    >
                      Show all images ({imageFields.length})
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
                    {visibleIndices.map((index, visiblePos) => {
                      const field = imageFields[index];
                      const isPrimary = watch(`images.${index}.isPrimary`);
                      const imageUrl = watch(`images.${index}.url`);
                      const currentImg = imagesList[index] ?? {};
                      const { matchedOption } = getImageColorInfo(
                        currentImg,
                        colorMaps
                      );
                      const selectedColorValue = matchedOption?.label ?? "";

                      const prevVisibleIdx =
                        visiblePos > 0 ? visibleIndices[visiblePos - 1] : null;
                      const nextVisibleIdx =
                        visiblePos < visibleIndices.length - 1
                          ? visibleIndices[visiblePos + 1]
                          : null;

                      return (
                        <div
                          key={field.id}
                          className={`relative flex flex-col border p-2 transition-all ${
                            isPrimary
                              ? "border-[#3d0a20] bg-gray-50/60 ring-1 ring-[#3d0a20]"
                              : "border-gray-200 bg-white"
                          }`}
                        >
                          <div className="relative mb-2 aspect-square w-full overflow-hidden bg-gray-100">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imageUrl}
                              alt="Product preview"
                              className="h-full w-full object-cover"
                            />
                            {isPrimary && (
                              <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-[#3d0a20] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase shadow-xs">
                                <Star className="h-3 w-3 fill-white" />
                                {matchedOption
                                  ? `Cover · ${matchedOption.label}`
                                  : "Shared Cover"}
                              </span>
                            )}
                            {matchedOption && (
                              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1.5 border border-gray-200 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-gray-800 shadow-xs backdrop-blur-xs">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-gray-300"
                                  style={{
                                    backgroundColor: matchedOption.colorHex,
                                  }}
                                />
                                {matchedOption.label}
                              </span>
                            )}
                          </div>

                          <div className="space-y-2">
                            <input
                              type="text"
                              {...register(`images.${index}.altText`)}
                              placeholder="Alt tag / description"
                              className={`${inputCls} py-1 text-xs`}
                            />

                            {colorOptions.length > 0 && (
                              <select
                                value={selectedColorValue}
                                onChange={(e) =>
                                  handleImageColorChange(index, e.target.value)
                                }
                                className={`${inputCls} py-1 text-xs`}
                                title="Assign this image to a color"
                              >
                                <option value="">
                                  — All colors (shared) —
                                </option>
                                {colorOptions.map((co) => (
                                  <option key={co.label} value={co.label}>
                                    {co.label}
                                  </option>
                                ))}
                              </select>
                            )}

                            <div className="flex items-center justify-between gap-1 pt-1">
                              <button
                                type="button"
                                onClick={() => setPrimaryImage(index)}
                                className={`text-xs font-semibold ${
                                  isPrimary
                                    ? "text-[#3d0a20]"
                                    : "text-gray-500 hover:text-gray-900"
                                }`}
                              >
                                {isPrimary
                                  ? matchedOption
                                    ? `★ ${matchedOption.label} Cover`
                                    : "★ Primary Cover"
                                  : "Set as Cover"}
                              </button>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={prevVisibleIdx === null}
                                  onClick={() =>
                                    prevVisibleIdx !== null &&
                                    moveImage(index, prevVisibleIdx)
                                  }
                                  className="border border-gray-200 p-0.5 text-gray-500 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-30"
                                  title="Move earlier"
                                >
                                  <ChevronLeft className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={nextVisibleIdx === null}
                                  onClick={() =>
                                    nextVisibleIdx !== null &&
                                    moveImage(index, nextVisibleIdx)
                                  }
                                  className="border border-gray-200 p-0.5 text-gray-500 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-30"
                                  title="Move later"
                                >
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImage(index)}
                                  className="ml-1 text-xs font-semibold text-red-600 transition-colors hover:text-red-800"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Section: Variants & Pricing */}
          <div className="border border-gray-200 bg-white p-6 shadow-2xs">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold tracking-wider text-gray-900 uppercase">
                  Variants & Inventory
                </h2>
                <p className="text-xs text-gray-500">
                  Configure sizes, colors, SKUs, pricing, and stock levels.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPresetPicker(!showPresetPicker);
                    setShowColorPicker(false);
                  }}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    showPresetPicker
                      ? "border-[#3d0a20] bg-[#3d0a20]/5 text-[#3d0a20]"
                      : "border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                  }`}
                  title="Generate standard size curve variants in one click"
                >
                  <Zap className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  <span>Size Presets</span>
                  {showPresetPicker ? (
                    <ChevronUp className="h-3 w-3 text-gray-500" />
                  ) : (
                    <ChevronDown className="h-3 w-3 text-gray-500" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowColorPicker(!showColorPicker);
                    setShowPresetPicker(false);
                  }}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    showColorPicker
                      ? "border-[#3d0a20] bg-[#3d0a20]/5 text-[#3d0a20]"
                      : "border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                  }`}
                  title="Add multiple colors across your existing sizes in one click"
                >
                  <Palette className="h-3.5 w-3.5 text-[#3d0a20]" />
                  <span>Add Colours</span>
                  {showColorPicker ? (
                    <ChevronUp className="h-3 w-3 text-gray-500" />
                  ) : (
                    <ChevronDown className="h-3 w-3 text-gray-500" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleAutoGenerateSkus}
                  className="inline-flex items-center gap-1.5 border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                  title="Auto-fill missing SKUs based on slug, color, and size"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Auto SKUs</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    appendVariant({
                      sku: "",
                      size: "M",
                      colorName: "Black",
                      colorHex: "#000000",
                      price: watchVariants?.[0]?.price || 0,
                      mrp: watchVariants?.[0]?.mrp || 0,
                      weightInGrams: 100,
                      stockQuantity: 10,
                      lowStockAlert: 5,
                      isActive: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 border border-[#3d0a20] bg-[#3d0a20] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5c1130]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Variant</span>
                </button>
              </div>
            </div>

            {showColorPicker && (
              <div className="mb-4 space-y-3 border border-gray-200 bg-gray-50/80 p-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-gray-700 uppercase">
                    <Palette className="h-3.5 w-3.5 text-[#3d0a20]" />
                    Batch Add Colours
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Generates variants for every selected colour across all
                    current sizes
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PRESETS.map((preset) => {
                    const alreadyAdded = (watchVariants ?? []).some(
                      (v) =>
                        (v.colorName || "").trim().toLowerCase() ===
                        preset.name.toLowerCase()
                    );
                    const isSelected = selectedPresetColors.includes(
                      preset.name
                    );
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() =>
                          setSelectedPresetColors((prev) =>
                            prev.includes(preset.name)
                              ? prev.filter((c) => c !== preset.name)
                              : [...prev, preset.name]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-all ${
                          alreadyAdded
                            ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                            : isSelected
                              ? "border-[#3d0a20] bg-[#3d0a20] text-white"
                              : "border-gray-200 bg-white text-gray-800 hover:border-[#3d0a20]"
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-gray-300"
                          style={{ backgroundColor: preset.hex }}
                        />
                        <span>{preset.name}</span>
                        {alreadyAdded && (
                          <Check className="h-3 w-3 text-emerald-600" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-col gap-2 border-t border-gray-200 pt-2 sm:flex-row sm:items-center">
                  <span className="text-xs font-medium whitespace-nowrap text-gray-600">
                    Custom colour(s):
                  </span>
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="color"
                      value={customColorHex}
                      onChange={(e) => setCustomColorHex(e.target.value)}
                      className="h-8 w-8 shrink-0 cursor-pointer border border-gray-200 bg-white p-0.5"
                      title="Pick swatch hex for custom colour"
                    />
                    <input
                      type="text"
                      value={customColorName}
                      onChange={(e) => setCustomColorName(e.target.value)}
                      placeholder="e.g. Rose Gold, Olive (comma-separated)"
                      className="w-full border border-gray-200 bg-white px-3 py-1.5 text-xs placeholder:text-gray-400 focus:border-[#3d0a20] focus:ring-1 focus:ring-[#3d0a20] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const fromPresets = selectedPresetColors.map((name) => {
                          const found = COLOR_PRESETS.find(
                            (p) => p.name === name
                          );
                          return {
                            name,
                            hex: found?.hex ?? "#000000",
                          };
                        });
                        const fromCustom = customColorName
                          .split(",")
                          .map((c) => c.trim())
                          .filter(Boolean)
                          .map((name) => ({ name, hex: customColorHex }));
                        handleAddColors([...fromPresets, ...fromCustom]);
                      }}
                      className="shrink-0 border border-[#3d0a20] bg-[#3d0a20] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5c1130]"
                    >
                      Add Colours
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showPresetPicker && (
              <div className="mb-4 space-y-3 border border-gray-200 bg-gray-50/80 p-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-gray-700 uppercase">
                    <Zap className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    Quick Size Curve Presets
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Click a curve to generate all size variants with auto SKUs
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SIZE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplySizes(preset.sizes)}
                      className="inline-flex items-center gap-1.5 border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 transition-all hover:border-[#3d0a20] hover:text-[#3d0a20]"
                    >
                      <span className="font-semibold">{preset.label}</span>
                      <span className="text-[11px] text-gray-400">
                        ({preset.sizes.join(", ")})
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-2 border-t border-gray-200 pt-2 sm:flex-row sm:items-center">
                  <span className="text-xs font-medium whitespace-nowrap text-gray-600">
                    Or enter custom sizes:
                  </span>
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={customSizesInput}
                      onChange={(e) => setCustomSizesInput(e.target.value)}
                      placeholder="e.g. 30B, 32B, 34B, 36C"
                      className="w-full border border-gray-200 bg-white px-3 py-1.5 text-xs placeholder:text-gray-400 focus:border-[#3d0a20] focus:ring-1 focus:ring-[#3d0a20] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = customSizesInput
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (!parsed.length) {
                          toast.error("Please enter at least one size");
                          return;
                        }
                        handleApplySizes(parsed);
                        setCustomSizesInput("");
                      }}
                      className="shrink-0 border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                    >
                      Add Sizes
                    </button>
                  </div>
                </div>
              </div>
            )}

            {errors.variants?.message && (
              <div className="mb-4 flex items-center gap-2 border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{errors.variants.message}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-xs">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      SKU
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      Size
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      Color Swatch
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      Price (₹)
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      MRP (₹)
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      Stock
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold text-gray-600 uppercase">
                      Low Alert ≤
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold text-gray-600 uppercase">
                      Active
                    </th>
                    <th className="px-3 py-2.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {variantFields.map((field, index) => {
                    const price = Number(watchVariants?.[index]?.price || 0);
                    const mrp = Number(watchVariants?.[index]?.mrp || 0);
                    const hasPriceError = price > mrp && mrp > 0;
                    const discount = calcDiscount(price, mrp);

                    return (
                      <tr
                        key={field.id}
                        className="align-top hover:bg-gray-50/50"
                      >
                        {/* SKU */}
                        <td className="p-2">
                          <input
                            type="text"
                            {...register(`variants.${index}.sku`)}
                            placeholder="SKU-001"
                            className={`${inputCls} font-mono text-xs`}
                          />
                          {errors.variants?.[index]?.sku && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.sku?.message}
                            </p>
                          )}
                        </td>

                        {/* Size */}
                        <td className="p-2">
                          <input
                            type="text"
                            {...register(`variants.${index}.size`)}
                            placeholder="34B / S"
                            className={`${inputCls} w-20 text-center text-xs font-semibold`}
                          />
                          {errors.variants?.[index]?.size && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.size?.message}
                            </p>
                          )}
                        </td>

                        {/* Color */}
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              {...register(`variants.${index}.colorHex`)}
                              className="h-8 w-8 cursor-pointer rounded-none border border-gray-200 p-0.5"
                            />
                            <input
                              type="text"
                              {...register(`variants.${index}.colorName`)}
                              placeholder="Ruby"
                              className={`${inputCls} w-24 text-xs`}
                            />
                          </div>
                          {errors.variants?.[index]?.colorName && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.colorName?.message}
                            </p>
                          )}
                          {errors.variants?.[index]?.colorHex && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.colorHex?.message}
                            </p>
                          )}
                        </td>

                        {/* Price */}
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            {...register(`variants.${index}.price`, {
                              valueAsNumber: true,
                            })}
                            className={`${inputCls} w-24 text-xs font-medium`}
                          />
                          {errors.variants?.[index]?.price ? (
                            <p className="mt-1 text-[10px] font-bold text-red-500">
                              {errors.variants[index]?.price?.message}
                            </p>
                          ) : hasPriceError ? (
                            <p className="mt-1 text-[10px] font-bold text-red-500">
                              Price &gt; MRP
                            </p>
                          ) : discount > 0 ? (
                            <p className="mt-1 text-[10px] font-semibold text-emerald-600">
                              {discount}% OFF
                            </p>
                          ) : null}
                        </td>

                        {/* MRP */}
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            {...register(`variants.${index}.mrp`, {
                              valueAsNumber: true,
                            })}
                            className={`${inputCls} w-24 text-xs`}
                          />
                          {errors.variants?.[index]?.mrp && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.mrp?.message}
                            </p>
                          )}
                        </td>

                        {/* Stock */}
                        <td className="p-2">
                          <input
                            type="number"
                            {...register(`variants.${index}.stockQuantity`, {
                              valueAsNumber: true,
                            })}
                            className={`${inputCls} w-20 text-center text-xs font-bold`}
                          />
                          {errors.variants?.[index]?.stockQuantity && (
                            <p className="mt-1 text-[10px] text-red-500">
                              {errors.variants[index]?.stockQuantity?.message}
                            </p>
                          )}
                        </td>

                        {/* Low stock alert */}
                        <td className="p-2">
                          <input
                            type="number"
                            {...register(`variants.${index}.lowStockAlert`, {
                              valueAsNumber: true,
                            })}
                            className={`${inputCls} w-20 text-center text-xs`}
                          />
                        </td>

                        {/* Active toggle */}
                        <td className="p-2 pt-4 text-center">
                          <input
                            type="checkbox"
                            {...register(`variants.${index}.isActive`)}
                            className="h-4 w-4 cursor-pointer accent-[#3d0a20]"
                          />
                        </td>

                        {/* Delete */}
                        <td className="p-2 pt-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeVariant(index)}
                            disabled={variantFields.length === 1}
                            className="text-gray-400 transition-colors hover:text-red-600 disabled:opacity-30"
                            title={
                              variantFields.length === 1
                                ? "Product must have at least one variant"
                                : "Remove variant"
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section: Search Engine Optimization (SEO) */}
          <div className="border border-gray-200 bg-white p-6 shadow-2xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold tracking-wider text-gray-900 uppercase">
                  Search Engine Optimization (SEO)
                </h2>
                <p className="text-xs text-gray-500">
                  Preview and optimize how this product snippet looks on Google.
                </p>
              </div>
              <Globe className="h-4 w-4 text-gray-400" />
            </div>

            {/* Google Live SERP Preview Box */}
            <div className="mb-6 rounded-none border border-gray-200 bg-gray-50/60 p-4">
              <span className="text-[10px] font-bold tracking-wider text-gray-400 uppercase">
                Google Search Result Preview
              </span>
              <div className="mt-2 space-y-1">
                <div className="text-xs text-gray-600">
                  surekh.com &rsaquo; p &rsaquo;{" "}
                  <span className="font-mono text-gray-800">
                    {watchSlug || "product-slug"}
                  </span>
                </div>
                <div className="text-base font-medium text-blue-800 hover:underline">
                  {watchMetaTitle || watchName || "Product Name | Surekh"}
                </div>
                <div className="line-clamp-2 text-xs leading-relaxed text-gray-600">
                  {watchMetaDesc ||
                    "Explore premium, breathable lingerie designed with artisanal finesse and ultra-soft fabrics at Surekh."}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Page Meta Title</label>
                  <span className="text-[10px] text-gray-400">
                    {(watchMetaTitle || "").length} / 60 recommended
                  </span>
                </div>
                <input
                  type="text"
                  {...register("metaTitle")}
                  maxLength={255}
                  placeholder={
                    watchName ? `${watchName} | Surekh` : "Page Title"
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Page Meta Description</label>
                  <span className="text-[10px] text-gray-400">
                    {(watchMetaDesc || "").length} / 160 recommended
                  </span>
                </div>
                <textarea
                  {...register("metaDescription")}
                  rows={3}
                  placeholder="Summarize the product for search engine snippets..."
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar Column */}
        <div className="space-y-6 lg:col-span-4">
          {/* Card: Status & Visibility */}
          <div className="border border-gray-200 bg-white p-5 shadow-2xs">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-gray-900 uppercase">
              Visibility & Publishing
            </h2>

            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-3 rounded-none border border-gray-100 p-2.5 transition-colors hover:bg-gray-50">
                <input
                  type="checkbox"
                  {...register("isActive")}
                  className="mt-0.5 h-4 w-4 cursor-pointer accent-[#3d0a20]"
                />
                <div>
                  <span className="text-xs font-bold text-gray-900">
                    Active on Storefront
                  </span>
                  <p className="text-[11px] text-gray-500">
                    Product will be discoverable and purchasable by customers.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Card: Organization */}
          <div className="border border-gray-200 bg-white p-5 shadow-2xs">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-gray-900 uppercase">
              Organization
            </h2>

            <div className="space-y-4">
              <div>
                <label className={labelCls}>
                  Category <span className="text-red-500">*</span>
                </label>
                <select {...register("categoryId")} className={inputCls}>
                  <option value="">Select Category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.path ? `(${c.path})` : ""}
                    </option>
                  ))}
                </select>
                {errors.categoryId && (
                  <p className="mt-1 text-xs text-red-500">
                    {errors.categoryId.message}
                  </p>
                )}
              </div>

              <div>
                <label className={labelCls}>Brand (Optional)</label>
                <select {...register("brandId")} className={inputCls}>
                  <option value="">Select Brand</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelCls}>Tags</label>
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleAddTag}
                  placeholder="Type tag &amp; press Enter"
                  className={inputCls}
                />
                <p className="mt-1 text-[10px] text-gray-400">
                  Press Enter or comma to add tag
                </p>

                {tagList.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {tagList.map((tag, idx) => (
                      <span
                        key={`${tag}-${idx}`}
                        className="inline-flex items-center gap-1 border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          className="text-gray-400 hover:text-gray-900"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card: Logistics & Taxes */}
          <div className="border border-gray-200 bg-white p-5 shadow-2xs">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-gray-900 uppercase">
              Tax &amp; Logistics
            </h2>

            <div>
              <label className={labelCls}>HSN Code</label>
              <input
                type="text"
                {...register("hsnCode")}
                placeholder="e.g. 6212"
                maxLength={10}
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-gray-400">
                HSN code for GST invoice generation (e.g. 6212 for bras &amp;
                corsets).
              </p>
            </div>
          </div>

          {/* Card: Metadata & Information (when in Edit mode) */}
          {mode === "edit" && initialData?.id && (
            <div className="border border-gray-200 bg-gray-50 p-5 text-xs">
              <h2 className="mb-2 font-bold tracking-wider text-gray-700 uppercase">
                Record Metadata
              </h2>
              <div className="space-y-1.5 text-gray-500">
                <div className="flex items-center justify-between">
                  <span>Product ID:</span>
                  <div className="flex items-center gap-1 font-mono text-gray-900">
                    <span>{String(initialData.id).slice(0, 10)}...</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(String(initialData.id));
                        toast.success("Product ID copied");
                      }}
                      className="text-gray-400 hover:text-gray-700"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {initialData.createdAt && (
                  <div className="flex items-center justify-between">
                    <span>Created:</span>
                    <span className="font-medium text-gray-900">
                      {new Date(
                        String(initialData.createdAt)
                      ).toLocaleDateString()}
                    </span>
                  </div>
                )}

                {initialData.updatedAt && (
                  <div className="flex items-center justify-between">
                    <span>Last Updated:</span>
                    <span className="font-medium text-gray-900">
                      {new Date(
                        String(initialData.updatedAt)
                      ).toLocaleDateString()}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
