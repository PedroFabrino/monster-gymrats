import { z } from "zod";
import type { PhotoStorageGateway } from "@/application/ports";
import type { ImageMimeType } from "@/domain/image-fingerprint";
import { pickSafeHttpUrl } from "@/domain/url";

export interface PhotoStorageClientLike {
  readonly storage: {
    from(bucket: string): {
      upload(
        path: string,
        fileBody: Uint8Array,
        options: { readonly contentType: string; readonly upsert: boolean },
      ): Promise<{ readonly error: { readonly message: string } | null }>;
      createSignedUrls(
        paths: string[],
        expiresIn: number,
      ): Promise<{
        readonly data: unknown;
        readonly error: { readonly message: string } | null;
      }>;
    };
  };
}

const BUCKET = "check-in-photos";
const SIGNED_URL_TTL_SECONDS = 3600;

const SignedUrlEntrySchema = z.object({
  path: z.string().nullable().optional(),
  signedUrl: z.string().nullable(),
});

function extensionForMime(mimeType: ImageMimeType): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

/** Uploads verified Check-In photos and issues short-lived signed URLs for shared Club viewing. */
export class SupabasePhotoStorageGateway implements PhotoStorageGateway {
  public constructor(private readonly client: PhotoStorageClientLike) {}

  public async uploadCheckInPhoto(input: {
    readonly memberId: string;
    readonly checkInId: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  }): Promise<string | null> {
    const ext = extensionForMime(input.mimeType);
    const objectPath = `${input.memberId}/${input.checkInId}.${ext}`;
    const { error } = await this.client.storage.from(BUCKET).upload(objectPath, input.bytes, {
      contentType: input.mimeType,
      upsert: false,
    });
    if (error !== null) {
      throw new Error(`Failed to upload Check-In photo: ${error.message}`);
    }
    return objectPath;
  }

  public async createSignedPhotoUrls(
    paths: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (paths.length === 0) return new Map();
    const { data, error } = await this.client.storage
      .from(BUCKET)
      .createSignedUrls([...paths], SIGNED_URL_TTL_SECONDS);
    if (error !== null) {
      throw new Error(`Failed to sign Check-In photos: ${error.message}`);
    }
    const entries = z.array(SignedUrlEntrySchema).parse(data ?? []);
    const map = new Map<string, string>();
    for (const [index, entry] of entries.entries()) {
      const path = entry.path ?? paths[index];
      const safe = pickSafeHttpUrl(entry.signedUrl);
      if (path !== undefined && path !== null && safe !== null) {
        map.set(path, safe);
      }
    }
    return map;
  }
}

/** No-op storage adapter used when blob persistence is omitted in unit tests. */
export class NoopPhotoStorageGateway implements PhotoStorageGateway {
  public async uploadCheckInPhoto(): Promise<string | null> {
    return null;
  }

  public async createSignedPhotoUrls(): Promise<ReadonlyMap<string, string>> {
    return new Map();
  }
}
