/** @aiPurpose Share native Page observation values between domain and object clients. */
import {z} from 'zod';
import type {createBrowserReactObserver, BrowserReactDetail} from '@dancingai/inspection/react';
const text = z.string(), id = text.min(1).max(512);
export const resourceInfoSchema = z.object({id, kind: z.enum(['capture', 'attachment']), name: text, mediaType: text, sizeBytes: z.number().int().nonnegative(), capturedAt: text.optional()});
const localComponent = z.object({id, parentId: id.optional(), displayName: text, source: z.object({file:text,line:z.number().int().positive(),column:z.number().int().nonnegative().optional(),kind:z.enum(['create','definition','render']).optional(),name:text.optional()}).optional()});
type LocalExploration = ReturnType<ReturnType<typeof createBrowserReactObserver>['explore']>;
export const localSnapshotSchema: z.ZodType<LocalExploration> = z.object({status: z.enum(['ready', 'empty', 'unsupported', 'disposed']), verification: z.enum(['renderer', 'layout']), components: z.array(localComponent), reason: text.optional(), boxes: z.array(z.object({componentId: id, box: z.object({x: z.number().finite(), y: z.number().finite(), width: z.number().finite().nonnegative(), height: z.number().finite().nonnegative()}), basis: z.literal('descendant-dom')}))});
export const localDetailSchema: z.ZodType<BrowserReactDetail> = z.object({component: localComponent, props: z.json(), state: z.json().optional(), slots: z.array(z.object({index: z.number().int(), preview: z.json()})), gaps: z.array(text)});
