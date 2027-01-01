import type { Category, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { EyeState, GazeDirection, HandGesture } from '../types';

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Classifies whether a finger is extended by comparing tip->wrist vs pip->wrist
 * distance. More robust to rotated hands than checking raw y-coordinates alone.
 */
function isFingerExtended(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
): boolean {
  const wrist = landmarks[0];
  const tipDist = dist2D(landmarks[tipIdx], wrist);
  const pipDist = dist2D(landmarks[pipIdx], wrist);
  const mcpDist = dist2D(landmarks[mcpIdx], wrist);
  return tipDist > pipDist * 1.06 && tipDist > mcpDist * 1.25;
}

function isThumbExtended(landmarks: NormalizedLandmark[]): boolean {
  const pinkyMcp = landmarks[17];
  const indexMcp = landmarks[5];
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const palmWidth = Math.max(0.05, dist2D(indexMcp, pinkyMcp));
  return dist2D(thumbTip, pinkyMcp) > palmWidth * 1.05 && dist2D(thumbTip, indexMcp) > dist2D(thumbIp, indexMcp) * 0.9;
}

export function getPinchDistance(landmarks: NormalizedLandmark[]): number {
  const palmScale = Math.max(0.06, dist2D(landmarks[0], landmarks[9]));
  return dist2D(landmarks[4], landmarks[8]) / palmScale;
}

export function classifyHandGesture(landmarks: NormalizedLandmark[]): HandGesture {
  if (!landmarks || landmarks.length < 21) return 'NONE';

  const pinchRatio = getPinchDistance(landmarks);
  const indexUp = isFingerExtended(landmarks, 8, 6, 5);
  const middleUp = isFingerExtended(landmarks, 12, 10, 9);
  const ringUp = isFingerExtended(landmarks, 16, 14, 13);
  const pinkyUp = isFingerExtended(landmarks, 20, 18, 17);
  const thumbUp = isThumbExtended(landmarks);

  // Open palm (4+ fingers clearly open, not pinching)
  if (indexUp && middleUp && ringUp && pinkyUp && pinchRatio > 0.42) {
    return 'PALM';
  }

  // Pinch (thumb & index tips touching / very close)
  if (pinchRatio < 0.34 && !(middleUp && ringUp && pinkyUp && pinchRatio > 0.25)) {
    return 'PINCH';
  }

  // Draw: index extended, middle & ring & pinky tucked
  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'DRAW';
  }

  // Peace / Victory: index + middle up, ring + pinky down
  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return 'PEACE';
  }

  // Fist: no fingers up (thumb optional)
  if (!indexUp && !middleUp && !ringUp && !pinkyUp && !thumbUp) {
    return 'FIST';
  }
  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'FIST';
  }

  return 'PINCH';
}

function getBlendshapeScore(categories: Category[] | undefined, name: string): number {
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

/**
 * Estimates eye gaze direction using MediaPipe iris centers (#468 & #473)
 * relative to eye corners and upper/lower eyelids.
 * Note: mirror=true flips X so looking to user's right produces positive gazeX.
 */
export function analyzeFaceAndEyes(
  landmarks: NormalizedLandmark[] | undefined,
  blendshapes: Category[] | undefined,
  mirror: boolean,
): EyeState {
  const empty: EyeState = {
    gaze: 'CENTER',
    gazeX: 0,
    gazeY: 0,
    leftIris: null,
    rightIris: null,
    leftBlink: 0,
    rightBlink: 0,
    smile: 0,
    browRaise: 0,
    jawOpen: 0,
  };

  if (!landmarks || landmarks.length < 478) {
    return empty;
  }

  // MediaPipe FaceLandmarker iris indices
  const leftIris = landmarks[468];
  const rightIris = landmarks[473];

  // Eye socket reference landmarks
  // Left eye (subject's right eye in camera): outer 33, inner 133, top 159, bottom 145
  // Right eye (subject's left eye in camera): inner 362, outer 263, top 386, bottom 374
  const lRatioX = (leftIris.x - landmarks[33].x) / Math.max(0.001, landmarks[133].x - landmarks[33].x);
  const rRatioX = (rightIris.x - landmarks[362].x) / Math.max(0.001, landmarks[263].x - landmarks[362].x);

  const lRatioY = (leftIris.y - landmarks[159].y) / Math.max(0.001, landmarks[145].y - landmarks[159].y);
  const rRatioY = (rightIris.y - landmarks[386].y) / Math.max(0.001, landmarks[374].y - landmarks[386].y);

  // Average normalized gaze offset centered around 0
  let rawGazeX = ((lRatioX + rRatioX) * 0.5 - 0.5) * 4.2;
  const rawGazeY = ((lRatioY + rRatioY) * 0.5 - 0.48) * 3.8;

  if (mirror) {
    rawGazeX = -rawGazeX;
  }

  const gazeX = Math.max(-1, Math.min(1, rawGazeX));
  const gazeY = Math.max(-1, Math.min(1, rawGazeY));

  let gaze: GazeDirection = 'CENTER';
  if (Math.abs(gazeX) > 0.34 && Math.abs(gazeX) >= Math.abs(gazeY)) {
    gaze = gazeX > 0 ? 'RIGHT' : 'LEFT';
  } else if (Math.abs(gazeY) > 0.38) {
    gaze = gazeY > 0 ? 'DOWN' : 'UP';
  }

  const leftBlink = getBlendshapeScore(blendshapes, 'eyeBlinkLeft');
  const rightBlink = getBlendshapeScore(blendshapes, 'eyeBlinkRight');
  const smile =
    (getBlendshapeScore(blendshapes, 'mouthSmileLeft') +
      getBlendshapeScore(blendshapes, 'mouthSmileRight')) *
    0.5;
  const browRaise =
    (getBlendshapeScore(blendshapes, 'browInnerUp') +
      getBlendshapeScore(blendshapes, 'browOuterUpLeft') +
      getBlendshapeScore(blendshapes, 'browOuterUpRight')) /
    3;
  const jawOpen = getBlendshapeScore(blendshapes, 'jawOpen');

  return {
    gaze,
    gazeX,
    gazeY,
    leftIris: { x: leftIris.x, y: leftIris.y, z: leftIris.z },
    rightIris: { x: rightIris.x, y: rightIris.y, z: rightIris.z },
    leftBlink,
    rightBlink,
    smile,
    browRaise,
    jawOpen,
  };
}
