"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { glassPanel } from "@/components/admin/glass";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type { NewsCategory } from "@/server/news/admin-queries";
import {
  removeNewsCategoryDefaultImageAction,
  removeNewsGenericDefaultImageAction,
  updateUsePublisherPhotosAction,
  uploadNewsCategoryDefaultImageAction,
  uploadNewsGenericDefaultImageAction,
} from "./actions";

const CATEGORIES: NewsCategory[] = [
  "banking_rbi",
  "scams_fraud",
  "economy_inflation",
  "markets_investor_protection",
  "ipos_new_listings",
  "mutual_funds",
  "global_markets",
  "tax",
  "jobs_skills_startups",
  "upi_digital_payments",
];

function humanize(category: string): string {
  return category.replace(/_/g, " ");
}

export type NewsImageSettings = {
  usePublisherPhotos: boolean;
  categoryDefaultImageUrls: Record<NewsCategory, string | null>;
  genericDefaultImageUrl: string | null;
};

function ImageSlot({
  label,
  url,
  isPending,
  onUpload,
  onRemove,
}: {
  label: string;
  url: string | null;
  isPending: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-foreground capitalize">{label}</p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed URL, not a static asset
        <img src={url} alt="" className="h-20 w-32 rounded-md border border-border object-cover shadow-sm" />
      ) : (
        <div className="flex h-20 w-32 items-center justify-center rounded-md border border-dashed border-border bg-muted/30 text-xs text-muted-foreground">
          No default yet
        </div>
      )}
      <Input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={isPending}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = "";
        }}
      />
      {url && (
        <Button type="button" variant="ghost" size="sm" disabled={isPending} onClick={onRemove}>
          Remove
        </Button>
      )}
    </div>
  );
}

// news-images: kill switch (default ON for the testing phase - the
// founder's explicit decision) + per-category/generic default images.
// Same upload/storage pattern as worlds.artKey/cardMediaKey - a unique S3
// key per upload (never a fixed path), real checks (byte-sniffed format,
// 1MB cap) live server-side (src/server/news/service.ts), this is UI-only.
export function NewsImageSettingsEditor({ settings }: { settings: NewsImageSettings }) {
  const [isPending, startTransition] = useTransition();

  function toggleUsePublisherPhotos(next: boolean) {
    startTransition(async () => {
      const result = await updateUsePublisherPhotosAction(next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(next ? "Publisher photos enabled" : "Publisher photos disabled");
    });
  }

  function uploadCategoryDefault(category: NewsCategory, file: File) {
    startTransition(async () => {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("file", file);
      const result = await uploadNewsCategoryDefaultImageAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Default image uploaded");
    });
  }

  function removeCategoryDefault(category: NewsCategory) {
    startTransition(async () => {
      const result = await removeNewsCategoryDefaultImageAction(category);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Default image removed");
    });
  }

  function uploadGenericDefault(file: File) {
    startTransition(async () => {
      const formData = new FormData();
      formData.append("file", file);
      const result = await uploadNewsGenericDefaultImageAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Generic default image uploaded");
    });
  }

  function removeGenericDefault() {
    startTransition(async () => {
      const result = await removeNewsGenericDefaultImageAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Generic default image removed");
    });
  }

  return (
    <div className={glassPanel("max-w-4xl space-y-4 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">News images</h2>
        <p className="text-xs text-muted-foreground">
          What image shows on a story card/detail when there&apos;s no (or a disabled) publisher
          photo.
        </p>
      </div>
      <div className="space-y-4">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={settings.usePublisherPhotos}
            disabled={isPending}
            onChange={(e) => toggleUsePublisherPhotos(e.target.checked)}
          />
          Use publisher photos
        </label>
        {settings.usePublisherPhotos && (
          <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <p className="font-semibold">Testing phase only - review before go-live:</p>
            <ul className="list-inside list-disc space-y-0.5">
              <li>
                Publisher photos aren&apos;t licensed - turn this off (category/generic defaults
                only) or get a real license before a real launch.
              </li>
              <li>Images are never safety-checked - only the story TEXT goes through the AI suitability gate.</li>
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          When off, the app never receives a publisher photo URL - every story falls back to its
          category default, then the generic default below.
        </p>

        <div className="space-y-1.5">
          <Label>Generic default (final fallback)</Label>
          <ImageSlot
            label="generic"
            url={settings.genericDefaultImageUrl}
            isPending={isPending}
            onUpload={uploadGenericDefault}
            onRemove={removeGenericDefault}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Category defaults</Label>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {CATEGORIES.map((category) => (
              <ImageSlot
                key={category}
                label={humanize(category)}
                url={settings.categoryDefaultImageUrls[category]}
                isPending={isPending}
                onUpload={(file) => uploadCategoryDefault(category, file)}
                onRemove={() => removeCategoryDefault(category)}
              />
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">PNG, JPEG or WebP, up to 1MB.</p>
      </div>
    </div>
  );
}
