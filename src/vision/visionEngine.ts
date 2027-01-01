import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type FaceLandmarkerResult,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';

export interface VisionModels {
  handLandmarker: HandLandmarker;
  faceLandmarker: FaceLandmarker;
  backend: 'GPU' | 'CPU';
}

const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

async function createPair(
  fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  delegate: 'GPU' | 'CPU',
): Promise<VisionModels> {
  const [handLandmarker, faceLandmarker] = await Promise.all([
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: HAND_MODEL_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    }),
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: FACE_MODEL_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.55,
      minFacePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    }),
  ]);

  return { handLandmarker, faceLandmarker, backend: delegate };
}

/**
 * Loads MediaPipe HandLandmarker + FaceLandmarker sharing a single WASM runtime.
 * Prefers local /wasm files (copied from node_modules) for reliable loading,
 * and falls back gracefully from GPU WebGL to CPU if needed.
 */
export async function loadVisionModels(): Promise<VisionModels> {
  const fileset = await FilesetResolver.forVisionTasks('/wasm');
  try {
    return await createPair(fileset, 'GPU');
  } catch (gpuError) {
    console.warn('GPU delegate unavailable, falling back to CPU:', gpuError);
    return await createPair(fileset, 'CPU');
  }
}

export function detectFrame(
  models: VisionModels,
  video: HTMLVideoElement,
  timestampMs: number,
): { hands: HandLandmarkerResult; face: FaceLandmarkerResult } {
  const hands = models.handLandmarker.detectForVideo(video, timestampMs);
  const face = models.faceLandmarker.detectForVideo(video, timestampMs);
  return { hands, face };
}
