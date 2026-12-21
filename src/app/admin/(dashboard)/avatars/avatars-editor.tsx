"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import type { LocalizedText } from "@/server/shared/schemas";
import {
  createAvatarAction,
  deleteAvatarAction,
  replaceAvatarImageAction,
  reorderAvatarAction,
  setDefaultAvatarAction,
  updateAvatarAction,
} from "./actions";

type AvatarRow = {
  id: string;
  name: LocalizedText;
  imageUrl: string;
  sortOrder: number;
  active: boolean;
  isDefault: boolean;
  usageCount: number;
};

function NameInputs({
  name,
  onChange,
  disabled,
}: {
  name: LocalizedText;
  onChange: (name: LocalizedText) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <Input placeholder="English" className="w-28" disabled={disabled} value={name.en} onChange={(e) => onChange({ ...name, en: e.target.value })} />
      <Input placeholder="Hindi" className="w-28" disabled={disabled} value={name.hi} onChange={(e) => onChange({ ...name, hi: e.target.value })} />
      <Input placeholder="Hinglish" className="w-28" disabled={disabled} value={name.hx} onChange={(e) => onChange({ ...name, hx: e.target.value })} />
    </div>
  );
}

function nameError(name: LocalizedText): string | null {
  if (!name.en.trim() || !name.hi.trim() || !name.hx.trim()) return "All three languages are required";
  return null;
}

function Thumbnail({ imageUrl }: { imageUrl: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed URL, not a static asset
    <img src={imageUrl} alt="" className="h-14 w-14 rounded-full border border-border object-cover shadow-sm" />
  );
}

function AvatarRowEditor({
  avatar,
  canEdit,
  canDelete,
  avatarCount,
}: {
  avatar: AvatarRow;
  canEdit: boolean;
  canDelete: boolean;
  avatarCount: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState({ name: avatar.name, active: avatar.active });
  const [deleteOpen, setDeleteOpen] = useState(false);

  const error = nameError(form.name);
  const dirty = form.name.en !== avatar.name.en || form.name.hi !== avatar.name.hi || form.name.hx !== avatar.name.hx || form.active !== avatar.active;

  function save() {
    startTransition(async () => {
      const result = await updateAvatarAction({ id: avatar.id, ...form });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Avatar saved");
    });
  }

  function replaceImage(file: File) {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", avatar.id);
      formData.set("file", file);
      const result = await replaceAvatarImageAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Image replaced");
    });
  }

  function setDefault() {
    startTransition(async () => {
      const result = await setDefaultAvatarAction({ id: avatar.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Set as default");
    });
  }

  function move(delta: 1 | -1) {
    const newOrder = avatar.sortOrder + delta;
    if (newOrder < 1 || newOrder > avatarCount) return;
    startTransition(async () => {
      const result = await reorderAvatarAction({ id: avatar.id, newOrder });
      if (!result.ok) toast.error(result.error);
    });
  }

  function confirmDelete() {
    setDeleteOpen(false);
    startTransition(async () => {
      const result = await deleteAvatarAction({ id: avatar.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Avatar deleted");
    });
  }

  return (
    <>
      <TableRow>
        <TableCell className="space-y-1">
          <Thumbnail imageUrl={avatar.imageUrl} />
          {canEdit && (
            <Input
              type="file"
              accept="image/png,image/webp"
              disabled={isPending}
              className="w-40 text-xs"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) replaceImage(file);
              }}
            />
          )}
        </TableCell>
        <TableCell>
          <NameInputs name={form.name} onChange={(name) => setForm({ ...form, name })} disabled={!canEdit} />
          {error && <p className="text-xs text-destructive">{error}</p>}
        </TableCell>
        <TableCell>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.active}
              disabled={!canEdit || avatar.isDefault}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            {avatar.isDefault && <span className="text-xs text-muted-foreground">(the default - always active)</span>}
          </div>
        </TableCell>
        <TableCell>
          {avatar.isDefault ? (
            <Badge>Default</Badge>
          ) : (
            canEdit && (
              <Button type="button" size="sm" variant="outline" onClick={setDefault} disabled={isPending || !avatar.active}>
                Set default
              </Button>
            )
          )}
        </TableCell>
        <TableCell className="text-sm text-muted-foreground">{avatar.usageCount}</TableCell>
        <TableCell>
          {canEdit && (
            <div className="flex gap-1">
              <Button type="button" size="sm" variant="outline" onClick={() => move(-1)} disabled={isPending || avatar.sortOrder <= 1}>
                ↑
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => move(1)} disabled={isPending || avatar.sortOrder >= avatarCount}>
                ↓
              </Button>
            </div>
          )}
        </TableCell>
        <TableCell className="space-x-2">
          {canEdit && (
            <Button type="button" size="sm" onClick={save} disabled={isPending || error !== null || !dirty}>
              Save
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
              disabled={isPending || avatar.isDefault}
              title={avatar.isDefault ? "Make another avatar the default first" : undefined}
            >
              Delete
            </Button>
          )}
        </TableCell>
      </TableRow>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className={GLASS_PANEL}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this avatar?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{avatar.name.en}&quot; will be permanently removed.{" "}
              {avatar.usageCount > 0
                ? `${avatar.usageCount} learner${avatar.usageCount === 1 ? "" : "s"} currently ${avatar.usageCount === 1 ? "has" : "have"} this avatar selected - they will fall back to the default avatar.`
                : "No learner currently has this avatar selected."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const BLANK_NAME: LocalizedText = { en: "", hi: "", hx: "" };

function NewAvatarRow() {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(BLANK_NAME);
  const [file, setFile] = useState<File | null>(null);

  const error = nameError(name) ?? (file ? null : "An image is required");

  function create() {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("name.en", name.en);
      formData.set("name.hi", name.hi);
      formData.set("name.hx", name.hx);
      if (file) formData.set("file", file);
      const result = await createAvatarAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Avatar added");
      setName(BLANK_NAME);
      setFile(null);
    });
  }

  return (
    <TableRow>
      <TableCell>
        <Input
          type="file"
          accept="image/png,image/webp"
          disabled={isPending}
          className="w-40 text-xs"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </TableCell>
      <TableCell>
        <NameInputs name={name} onChange={setName} />
      </TableCell>
      <TableCell colSpan={4} className="text-xs text-muted-foreground">
        New avatars start active, at the end of the list.
      </TableCell>
      <TableCell>
        <Button type="button" size="sm" onClick={create} disabled={isPending || error !== null}>
          Add
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function AvatarsEditor({
  avatars,
  canCreate,
  canEdit,
  canDelete,
}: {
  avatars: AvatarRow[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const sorted = [...avatars].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className={cn(GLASS_PANEL, "space-y-4 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Avatars</h2>
        <p className="text-xs text-muted-foreground">
          PNG or WebP, square, 300KB max. Learners pick one of the active avatars below; anyone
          who hasn&apos;t picked one sees the current default. The default avatar can&apos;t be
          deactivated or deleted - make another avatar the default first.
        </p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Image</TableHead>
            <TableHead>Name (en / hi / hx)</TableHead>
            <TableHead>Active</TableHead>
            <TableHead>Default</TableHead>
            <TableHead>Used by</TableHead>
            <TableHead>Order</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((avatar) => (
            <AvatarRowEditor
              key={avatar.id}
              avatar={avatar}
              canEdit={canEdit}
              canDelete={canDelete}
              avatarCount={sorted.length}
            />
          ))}
          {canCreate && <NewAvatarRow />}
        </TableBody>
      </Table>
    </div>
  );
}
