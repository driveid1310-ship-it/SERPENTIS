import { Schema, model, type Document, Types } from 'mongoose';

export type DevicePlatform = 'android' | 'ios' | 'web';

export interface IDeviceToken extends Document {
  user: Types.ObjectId;
  token: string;
  platform: DevicePlatform;
  appVersion?: string;
  deviceName?: string;
  isActive: boolean;
  lastSeenAt: Date;
  invalidatedAt?: Date;
  invalidationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const deviceTokenSchema = new Schema<IDeviceToken>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 20,
      maxlength: 512,
    },
    platform: {
      type: String,
      enum: ['android', 'ios', 'web'],
      default: 'android',
      required: true,
    },
    appVersion: {
      type: String,
      trim: true,
      maxlength: 32,
    },
    deviceName: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    invalidatedAt: {
      type: Date,
    },
    invalidationReason: {
      type: String,
      trim: true,
      maxlength: 200,
    },
  },
  { timestamps: true },
);

deviceTokenSchema.index({ user: 1, isActive: 1 });
deviceTokenSchema.index({ isActive: 1, lastSeenAt: -1 });

const DeviceToken = model<IDeviceToken>('DeviceToken', deviceTokenSchema);

export default DeviceToken;
