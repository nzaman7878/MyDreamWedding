import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const EXPENSE_CATEGORIES = [
  "VENUE",
  "CATERING",
  "PHOTOGRAPHY",
  "VIDEOGRAPHY",
  "DECORATION",
  "CLOTHING",
  "JEWELLERY",
  "ENTERTAINMENT",
  "INVITATIONS",
  "GIFTS",
  "TRAVEL",
  "MAKEUP",
  "OTHER",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface ExpenseDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  title: string;
  amountPaise: number;
  currency: "INR";
  expenseDate: Date;
  category: ExpenseCategory;
  eventId: Types.ObjectId | null;
  vendorId: Types.ObjectId | null;
  notes: string | null;
  createdByMembershipId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<ExpenseDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ["INR"], required: true, default: "INR" },
    expenseDate: { type: Date, required: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", default: null },
    vendorId: { type: Schema.Types.ObjectId, ref: "Vendor", default: null },
    notes: { type: String, trim: true, maxlength: 2000, default: null },
    createdByMembershipId: {
      type: Schema.Types.ObjectId,
      ref: "WeddingMembership",
      required: true,
    },
  },
  { timestamps: true, collection: "expenses" },
);

expenseSchema.index({ weddingId: 1, expenseDate: -1, _id: -1 });
expenseSchema.index({ weddingId: 1, category: 1 });
expenseSchema.index({ weddingId: 1, eventId: 1 });
expenseSchema.index({ weddingId: 1, vendorId: 1 });

export function getExpenseModel(): Model<ExpenseDocument> {
  return (
    (mongoose.models.Expense as Model<ExpenseDocument> | undefined) ??
    mongoose.model<ExpenseDocument>("Expense", expenseSchema, "expenses")
  );
}
