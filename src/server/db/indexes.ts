import "server-only";
import { getUserModel, getSessionModel, getPasswordResetTokenModel } from "@/modules/auth/models";
import { getCoverUploadModel } from "@/modules/covers/models";
import { getEmailJobModel } from "@/modules/email-jobs/models";
import { getEventModel } from "@/modules/events/models";
import { getExpenseModel } from "@/modules/expenses/models";
import { getGuestModel } from "@/modules/guests/models";
import { getWeddingMemberInvitationModel } from "@/modules/members/models";
import { getPhotoModel } from "@/modules/photos/models";
import { getTaskModel } from "@/modules/tasks/models";
import { getVendorModel } from "@/modules/vendors/models";
import { getWeddingModel, getWeddingMembershipModel } from "@/modules/wedding/models";
import { getRateLimitModel } from "../security/rate-limit";

export async function verifyIndexes(apply = false) {
  const models = [
    getUserModel(), getSessionModel(), getPasswordResetTokenModel(),
    getCoverUploadModel(),
    getEmailJobModel(),
    getEventModel(),
    getExpenseModel(),
    getGuestModel(),
    getWeddingMemberInvitationModel(),
    getPhotoModel(),
    getTaskModel(),
    getVendorModel(),
    getWeddingModel(), getWeddingMembershipModel(),
    getRateLimitModel(),
  ];
  for (const model of models) {
    // Never use syncIndexes here. Operators may manage additional indexes.
    if (apply) await model.createIndexes();
    const { toCreate } = await model.diffIndexes();
    if (toCreate.length) throw new Error(`Missing indexes on ${model.collection.name}`);
  }
  return models.length;
}
