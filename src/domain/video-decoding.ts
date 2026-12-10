import { z } from 'zod';

export const VIDEO_DECODINGS = ['cpu', 'gpu'] as const;

export type VideoDecoding = (typeof VIDEO_DECODINGS)[number];

export const VIDEO_DECODING_DEFAULT: VideoDecoding = 'cpu';

export const videoDecodingSchema = z.enum(VIDEO_DECODINGS);
