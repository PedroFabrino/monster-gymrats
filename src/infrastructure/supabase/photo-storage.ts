import type { SupabaseClient } from "@supabase/supabase-js";
import type { PhotoStorageGateway } from "@/application/ports";
import type { ImageMimeType } from "@/domain/image-fingerprint";

const BUCKET = "check-in-photos";

function extensionForMime(mimeType: ImageMimeType): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

/** Uploads verified Check-In photos to private Supabase Storage under member-scoped paths. */
export class SupabasePhotoStorageGateway implements PhotoStorageGateway {
  public constructor(private readonly client: SupabaseClient) {}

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
}

/** No-op storage adapter used when blob persistence is omitted in unit tests. */
export class NoopPhotoStorageGateway implements PhotoStorageGateway {
  public async uploadCheckInPhoto(): Promise<string | null> {
    return null;
  }
}
