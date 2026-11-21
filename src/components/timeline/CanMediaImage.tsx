"use client";

import type { Flavor, PhotoScene } from "@/types/domain";
import { CanPhoto } from "@/components/ui/CanArt";
import { isSafeRasterImageDataUrl } from "@/domain/image-fingerprint";
import { pickSafeHttpUrl } from "@/domain/url";

const PENDING_COLOR = "#A3E635";

export function CanMediaImage({
  photoDataUrl,
  photoUrl,
  scene,
  flavor,
  alt,
  className,
  voided,
}: {
  readonly photoDataUrl?: string | undefined;
  readonly photoUrl?: string | null | undefined;
  readonly scene: PhotoScene;
  readonly flavor: Flavor | undefined;
  readonly alt: string;
  readonly className: string;
  readonly voided: boolean;
}) {
  const safeInline = isSafeRasterImageDataUrl(photoDataUrl) ? photoDataUrl : null;
  const safeRemote = pickSafeHttpUrl(photoUrl);
  const src = safeInline ?? safeRemote;
  if (src !== null) {
    return (
      <img
        src={src}
        alt={alt}
        className={`${className} object-cover ${voided ? "opacity-60 grayscale" : ""}`}
      />
    );
  }
  return (
    <CanPhoto
      scene={scene}
      color={flavor?.color ?? PENDING_COLOR}
      accent={flavor?.accent ?? "#0A0B0E"}
      className={className}
      voided={voided}
    />
  );
}
