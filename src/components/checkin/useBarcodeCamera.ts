"use client";

import { useEffect, useRef } from "react";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<readonly { readonly rawValue?: string }[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { readonly formats?: readonly string[] }): BarcodeDetectorLike;
}

declare global {
  interface Window {
    readonly BarcodeDetector?: BarcodeDetectorConstructor;
  }
}

function stopMediaStream(stream: MediaStream | null): void {
  if (stream === null) return;
  for (const track of stream.getTracks()) track.stop();
}

async function playCameraStream(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" },
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    stopMediaStream(stream);
    throw error;
  }
  return stream;
}

async function openDetectorStream(input: {
  readonly Detector: BarcodeDetectorConstructor;
  readonly video: HTMLVideoElement;
  readonly isCancelled: () => boolean;
  readonly onDetected: (code: string) => void;
}): Promise<{ readonly stream: MediaStream; readonly timerId: number }> {
  const stream = await playCameraStream(input.video);
  if (input.isCancelled()) {
    stopMediaStream(stream);
    return { stream, timerId: 0 };
  }
  const detector = new input.Detector({ formats: ["upc_a", "upc_e", "ean_13", "ean_8"] });
  const timerId = window.setInterval(() => {
    if (input.isCancelled()) return;
    void detector
      .detect(input.video)
      .then((codes) => {
        const raw = codes[0]?.rawValue;
        if (raw !== undefined && raw.length > 0) input.onDetected(raw);
      })
      .catch(() => {
        // Skip single unreadable video frame; polling continues until stop or unmount.
      });
  }, 300);
  return { stream, timerId };
}

function startBarcodeDetectionSession(opts: {
  readonly video: HTMLVideoElement | null;
  readonly onDetected: (code: string) => void;
  readonly onError: (message: string) => void;
}): (() => void) | undefined {
  const Detector = window.BarcodeDetector;
  if (Detector === undefined || navigator.mediaDevices === undefined || opts.video === null) {
    opts.onError("Camera barcode detection unavailable in this browser. Enter digits manually.");
    return undefined;
  }
  let cancelled = false;
  let stream: MediaStream | null = null;
  let timerId = 0;
  void openDetectorStream({
    Detector,
    video: opts.video,
    isCancelled: () => cancelled,
    onDetected: opts.onDetected,
  })
    .then((handle) => {
      if (cancelled) {
        window.clearInterval(handle.timerId);
        stopMediaStream(handle.stream);
        return;
      }
      stream = handle.stream;
      timerId = handle.timerId;
    })
    .catch(() => opts.onError("Camera access denied. Enter barcode digits manually."));

  return () => {
    cancelled = true;
    window.clearInterval(timerId);
    stopMediaStream(stream);
  };
}

/** Manages browser BarcodeDetector camera lifecycle safely across mount and unmount. */
export function useLiveBarcodeStream(input: {
  readonly active: boolean;
  readonly onDetected: (code: string) => void;
  readonly onError: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const callbacksRef = useRef({ onDetected: input.onDetected, onError: input.onError });
  useEffect(() => {
    callbacksRef.current = { onDetected: input.onDetected, onError: input.onError };
  }, [input.onDetected, input.onError]);

  useEffect(() => {
    if (!input.active) return undefined;
    return startBarcodeDetectionSession({
      video: videoRef.current,
      onDetected: (code) => callbacksRef.current.onDetected(code),
      onError: (msg) => callbacksRef.current.onError(msg),
    });
  }, [input.active]);

  return videoRef;
}
