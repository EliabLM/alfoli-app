const IOS_DEVICE = /\b(iPhone|iPad|iPod)\b/;

export function isIphone(userAgent: string): boolean {
  return IOS_DEVICE.test(userAgent);
}
