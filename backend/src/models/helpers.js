import mongoose from 'mongoose';
export const { Schema, model } = mongoose;
export const ObjectId = Schema.Types.ObjectId;
export const ref = (name, extra = {}) => ({ type: ObjectId, ref: name, ...extra });
/** Money is always stored as an integer number of cents. */
export const money = (extra = {}) => ({ type: Number, min: 0, validate: { validator: (v) => v == null || Number.isSafeInteger(v), message: '{PATH} must be a whole number of cents' }, ...extra });
export const str = (extra = {}) => ({ type: String, trim: true, ...extra });
export const image = { url: String, storageKey: String };
export const status = (values, def) => ({ type: String, enum: values, default: def || values[0], index: true });
