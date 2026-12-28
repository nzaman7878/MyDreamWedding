import "server-only";
import { Types } from "mongoose";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { notFoundError, validationError } from "@/server/http/errors";
import { type UpdateLivestreamInput } from "./schemas";
import { parseYouTubeUrl } from "./youtube";

export interface LivestreamSettingsData {
  youtubeUrl: string | null;
  embedUrl: string | null;
  isEnabled: boolean;
}

function toLivestreamData(livestream: {
  youtubeUrl: string | null;
  isEnabled: boolean;
}): LivestreamSettingsData {
  const parsed = livestream.youtubeUrl ? parseYouTubeUrl(livestream.youtubeUrl) : null;
  return {
    youtubeUrl: parsed ? parsed.watchUrl : null,
    embedUrl: parsed ? parsed.embedUrl : null,
    isEnabled: Boolean(livestream.isEnabled && parsed),
  };
}

export async function getLivestreamSettings(weddingId: string): Promise<LivestreamSettingsData> {
  await connectDB();
  const Wedding = getWeddingModel();

  const wedding = await Wedding.findOne({ _id: new Types.ObjectId(weddingId), deletedAt: null })
    .select("livestream.youtubeUrl livestream.isEnabled")
    .lean();
  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return toLivestreamData(wedding.livestream);
}

export async function updateLivestreamSettings(
  weddingId: string,
  input: UpdateLivestreamInput,
): Promise<LivestreamSettingsData> {
  await connectDB();
  const Wedding = getWeddingModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const current = await Wedding.findOne({ _id: weddingObjectId, deletedAt: null })
    .select("livestream.youtubeUrl livestream.isEnabled")
    .lean();
  if (!current) {
    throw notFoundError("Wedding workspace was not found.");
  }

  const nextUrl =
    input.youtubeUrl !== undefined ? input.youtubeUrl : current.livestream.youtubeUrl;
  let nextEnabled =
    input.isEnabled !== undefined ? input.isEnabled : current.livestream.isEnabled;

  if (nextUrl === null) {
    nextEnabled = false;
  } else if (nextEnabled && !parseYouTubeUrl(nextUrl)) {
    throw validationError("Enter a valid YouTube URL before enabling livestream", {
      youtubeUrl: "Valid YouTube link required",
    });
  }

  if (input.isEnabled === true && nextUrl === null) {
    throw validationError("Add a YouTube link before enabling the livestream", {
      youtubeUrl: "Enter a valid YouTube video or livestream URL",
    });
  }

  const updated = await Wedding.findOneAndUpdate(
    { _id: weddingObjectId, deletedAt: null },
    {
      $set: {
        "livestream.youtubeUrl": nextUrl,
        "livestream.isEnabled": nextEnabled,
      },
    },
    { returnDocument: "after", runValidators: true },
  )
    .select("livestream.youtubeUrl livestream.isEnabled")
    .lean();

  if (!updated) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return toLivestreamData(updated.livestream);
}

export async function removeLivestreamSettings(weddingId: string): Promise<void> {
  await connectDB();
  const Wedding = getWeddingModel();

  const updated = await Wedding.findOneAndUpdate(
    { _id: new Types.ObjectId(weddingId), deletedAt: null },
    {
      $set: {
        "livestream.youtubeUrl": null,
        "livestream.isEnabled": false,
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw notFoundError("Wedding workspace was not found.");
  }
}
