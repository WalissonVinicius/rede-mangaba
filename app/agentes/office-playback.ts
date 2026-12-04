export const stepDuration = 8000;

export function advanceOfficeClock(elapsed: number, delta: number, count: number) {
  const duration = count * stepDuration;
  return duration ? (elapsed + Math.max(0, delta)) % duration : 0;
}

export function officeWalk(elapsed: number) {
  const time = (elapsed % stepDuration) / stepDuration;
  const stand = Math.max(0, Math.min(1, time / .06, (1 - time) / .09));
  const distance = Math.max(0, Math.min(1, (time - .035) / .345, (.91 - time) / .28));
  return { stand, distance, returnTrip: time >= .63, bounce: distance > 0 && distance < 1 ? Math.abs(Math.sin(time * Math.PI * 32)) * .065 : 0 };
}
