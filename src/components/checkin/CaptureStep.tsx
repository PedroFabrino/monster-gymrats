"use client";

import { AlertTriangle, Camera, RotateCcw } from "lucide-react";
import type { ChangeEvent } from "react";
import { CanPhoto } from "@/components/ui/CanArt";
import { SAMPLE_PRESETS, type SamplePreset } from "@/data/presets";
import { isSafeRasterImageDataUrl } from "@/domain/image-fingerprint";

export interface CaptureSource {
  readonly preset: SamplePreset;
  readonly previewUrl: string | null;
}

interface CaptureStepProps {
  readonly scanning: CaptureSource | null;
  readonly nonCan: CaptureSource | null;
  readonly error: string | null;
  readonly onUploadFile: (file: File) => void;
  readonly onManualFallback: (() => void) | null;
  readonly onSkipScan: (() => void) | null;
  readonly onPick: (preset: SamplePreset) => void;
  readonly onRetake: () => void;
  readonly onPostAnyway: () => void;
}

function PreviewImage({ source }: { readonly source: CaptureSource }) {
  if (isSafeRasterImageDataUrl(source.previewUrl)) {
    return (
      <img
        src={source.previewUrl}
        alt="Uploaded can preview"
        className="aspect-[4/3] w-full object-cover"
      />
    );
  }
  return (
    <CanPhoto
      scene={source.preset.scene}
      color={source.preset.canColor}
      accent="#0A0B0E"
      className="aspect-[4/3] w-full"
    />
  );
}

function ScanView({
  source,
  onSkip,
}: {
  readonly source: CaptureSource;
  readonly onSkip: (() => void) | null;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-volt/40">
      <PreviewImage source={source} />
      <div className="animate-scan absolute inset-x-0 h-0.5 bg-volt shadow-[0_0_16px_4px_rgba(149,214,0,0.6)]" />
      <div className="absolute inset-4 rounded-xl border-2 border-dashed border-volt/50" />
      <p className="metric absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-void/80 px-3 py-1 text-xs font-semibold text-volt backdrop-blur">
        Identifying can...
      </p>
      {onSkip !== null && (
        <button
          type="button"
          onClick={onSkip}
          className="btn-ghost absolute right-3 top-3 h-8 !px-3 text-xs"
        >
          Enter manually
        </button>
      )}
    </div>
  );
}

function NonCanWarning({
  source,
  onRetake,
  onPostAnyway,
}: {
  readonly source: CaptureSource;
  readonly onRetake: () => void;
  readonly onPostAnyway: () => void;
}) {
  return (
    <div className="flex animate-pop-in flex-col gap-4">
      <div className="overflow-hidden rounded-2xl">
        <PreviewImage source={source} />
      </div>
      <div className="flex gap-3 rounded-2xl border border-status-unverified/40 bg-status-unverified/10 p-4">
        <AlertTriangle className="h-5 w-5 shrink-0 text-status-unverified" />
        <div>
          <p className="font-semibold text-ink">
            We couldn&apos;t find a beverage can in this photo
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Posting anyway attaches the ⚠️ Unverified Can badge, and your Club can Call BS on it.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-primary !text-base" onClick={onRetake}>
          <RotateCcw className="h-4 w-4" /> Retake
        </button>
        <button type="button" className="btn-ghost" onClick={onPostAnyway}>
          Post Anyway
        </button>
      </div>
    </div>
  );
}

function PhotoUploadControl({ onUploadFile }: { readonly onUploadFile: (file: File) => void }) {
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file !== undefined) onUploadFile(file);
  };
  return (
    <label className="btn-primary press cursor-pointer">
      <Camera className="h-4 w-4" /> Snap or Upload Can Photo
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={onChange}
        className="sr-only"
      />
    </label>
  );
}

function PresetGrid({ onPick }: { readonly onPick: (preset: SamplePreset) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {SAMPLE_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onPick(p)}
          className="card press overflow-hidden text-left transition-colors hover:border-volt/50"
        >
          <CanPhoto
            scene={p.scene}
            color={p.canColor}
            accent="#0A0B0E"
            className="aspect-square w-full"
          />
          <div className="p-2.5">
            <p className="truncate text-xs font-semibold">{p.title}</p>
            <p className="text-[11px] text-ink-faint">{p.subtitle}</p>
          </div>
        </button>
      ))}
    </div>
  );
}

export function CaptureStep({
  scanning,
  nonCan,
  error,
  onUploadFile,
  onManualFallback,
  onSkipScan,
  onPick,
  onRetake,
  onPostAnyway,
}: CaptureStepProps) {
  if (scanning !== null) return <ScanView source={scanning} onSkip={onSkipScan} />;
  if (nonCan !== null) {
    return <NonCanWarning source={nonCan} onRetake={onRetake} onPostAnyway={onPostAnyway} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <PhotoUploadControl onUploadFile={onUploadFile} />
      {error !== null && (
        <div className="flex flex-col gap-2 rounded-xl border border-status-dispute/40 bg-status-dispute/10 p-3 text-xs text-status-dispute">
          <p>{error}</p>
          {onManualFallback !== null && (
            <button type="button" onClick={onManualFallback} className="btn-ghost h-9 text-ink">
              Pick Flavor or Scan Barcode Manually
            </button>
          )}
        </div>
      )}
      <p className="eyebrow mt-1">Or test with a sample preset</p>
      <PresetGrid onPick={onPick} />
    </div>
  );
}
