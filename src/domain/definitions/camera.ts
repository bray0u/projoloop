import { z } from 'zod';

export const CAMERA_DEFINITION_ID = 'capture.camera';
export const CAMERA_DEFINITION_VERSION = 1;

export const cameraParametersSchema = z.strictObject({
  mirror: z.boolean(),
});
export type CameraParameters = z.infer<typeof cameraParametersSchema>;

export function defaultCameraParameters(): CameraParameters {
  return { mirror: false };
}
