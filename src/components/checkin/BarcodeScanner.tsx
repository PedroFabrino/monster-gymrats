"use client";

import { Barcode, Camera, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { BrowserCheckInGateway } from "@/application/ports";
import { useCheckInGateway } from "@/state/CheckInGatewayProvider";
import type { Flavor } from "@/types/domain";
import { useLiveBarcodeStream } from "./useBarcodeCamera";

function CameraPreviewBox({
  videoRef,
  onStop,
}: {
  readonly videoRef: ReturnType<typeof useLiveBarcodeStream>;
  readonly onStop: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-volt/40 bg-void">
      <video ref={videoRef} playsInline muted className="aspect-[16/9] w-full object-cover" />
      <button
        type="button"
        onClick={onStop}
        aria-label="Close barcode camera"
        className="press absolute right-2 top-2 rounded-full bg-void/80 p-1.5 text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function ScannerControlsRow({
  cameraActive,
  onToggleCamera,
  onCancel,
}: {
  readonly cameraActive: boolean;
  readonly onToggleCamera: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <div className="flex items-center justify-between text-xs">
      <button
        type="button"
        className="flex items-center gap-1 font-semibold text-volt"
        onClick={onToggleCamera}
      >
        <Camera className="h-3.5 w-3.5" /> {cameraActive ? "Stop camera" : "Use camera scanner"}
      </button>
      <button type="button" className="text-ink-muted hover:text-ink" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function BarcodeInputForm(input: {
  readonly code: string;
  readonly busy: boolean;
  readonly onCodeChange: (next: string) => void;
  readonly onSubmit: () => void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    input.onSubmit();
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        className="input metric flex-1"
        value={input.code}
        onChange={(e) => input.onCodeChange(e.target.value)}
        placeholder="Enter UPC/EAN (e.g. 070910166299)"
        aria-label="Barcode number"
      />
      <button
        type="submit"
        disabled={input.busy || input.code.trim().length < 4}
        className="btn-primary !px-4 !text-sm"
      >
        {input.busy ? "..." : "Lookup"}
      </button>
    </form>
  );
}

interface BarcodeLookupOpts {
  readonly rawCode: string;
  readonly gateway: BrowserCheckInGateway;
  readonly abortRef: { current: AbortController | null };
  readonly setBusy: (busy: boolean) => void;
  readonly setNote: (note: string | null) => void;
  readonly onFound: (flavor: Flavor) => void;
  readonly onStatusChange: (status: "idle" | "found" | "missing") => void;
}

async function performBarcodeLookup(opts: BarcodeLookupOpts) {
  opts.abortRef.current?.abort();
  const controller = new AbortController();
  opts.abortRef.current = controller;
  opts.setBusy(true);
  opts.setNote(null);
  try {
    const res = await opts.gateway.identifyByBarcode(opts.rawCode, controller.signal);
    if (controller.signal.aborted) return;
    opts.setBusy(false);
    if (!res.ok) return opts.setNote(res.message);
    if (res.flavor === null) {
      opts.onStatusChange("missing");
      return opts.setNote("No catalog match for that barcode.");
    }
    opts.onStatusChange("found");
    opts.onFound(res.flavor);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    opts.setBusy(false);
    opts.setNote("Could not verify barcode right now.");
  }
}

interface BarcodeLookupState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly cameraActive: boolean;
  readonly setCameraActive: (next: boolean | ((prev: boolean) => boolean)) => void;
  readonly code: string;
  readonly setCode: (code: string) => void;
  readonly busy: boolean;
  readonly note: string | null;
  readonly setNote: (note: string | null) => void;
  readonly resolveDigits: (rawCode: string) => Promise<void>;
}

function useBarcodeLookup(
  onFlavorResolved: (flavor: Flavor) => void,
  onStatusChange: (status: "idle" | "found" | "missing") => void,
): BarcodeLookupState {
  const gateway = useCheckInGateway();
  const abortRef = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  const onFound = (flavor: Flavor) => {
    setCameraActive(false);
    setOpen(false);
    onFlavorResolved(flavor);
  };
  const resolveDigits = (rawCode: string) =>
    performBarcodeLookup({ rawCode, gateway, abortRef, setBusy, setNote, onFound, onStatusChange });
  return {
    open,
    setOpen,
    cameraActive,
    setCameraActive,
    code,
    setCode,
    busy,
    note,
    setNote,
    resolveDigits,
  };
}

function ScannerPanel({
  state,
  videoRef,
}: {
  readonly state: ReturnType<typeof useBarcodeLookup>;
  readonly videoRef: ReturnType<typeof useLiveBarcodeStream>;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-hairline bg-carbon p-3">
      {state.cameraActive && (
        <CameraPreviewBox videoRef={videoRef} onStop={() => state.setCameraActive(false)} />
      )}
      <BarcodeInputForm
        code={state.code}
        busy={state.busy}
        onCodeChange={state.setCode}
        onSubmit={() => void state.resolveDigits(state.code)}
      />
      <ScannerControlsRow
        cameraActive={state.cameraActive}
        onToggleCamera={() => state.setCameraActive((prev) => !prev)}
        onCancel={() => state.setOpen(false)}
      />
      {state.note !== null && <p className="text-xs text-status-unverified">{state.note}</p>}
    </div>
  );
}

/** Supports live browser camera BarcodeDetector scanning and manual UPC/EAN catalog lookup. */
export function BarcodeScanner({
  onFlavorResolved,
  onStatusChange,
  onTryPresetBarcode,
}: {
  readonly onFlavorResolved: (flavor: Flavor) => void;
  readonly onStatusChange: (status: "idle" | "found" | "missing") => void;
  readonly onTryPresetBarcode: (() => void) | null;
}) {
  const state = useBarcodeLookup(onFlavorResolved, onStatusChange);
  const videoRef = useLiveBarcodeStream({
    active: state.cameraActive,
    onDetected: (digits) => {
      state.setCameraActive(false);
      state.setCode(digits);
      void state.resolveDigits(digits);
    },
    onError: (msg) => {
      state.setCameraActive(false);
      state.setNote(msg);
    },
  });

  if (!state.open) {
    return (
      <button
        type="button"
        className="btn-ghost"
        onClick={() => (onTryPresetBarcode !== null ? onTryPresetBarcode() : state.setOpen(true))}
      >
        <Barcode className="h-4 w-4 text-volt" /> Scan Barcode
      </button>
    );
  }
  return <ScannerPanel state={state} videoRef={videoRef} />;
}
