const PLATFORM_LABELS: Record<string, string> = {
  ios: "iPhone ou iPad",
  android: "Android",
  web: "Navigateur web",
};

export function devicePlatformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] ?? platform;
}

export function deviceLabel(name: string | null, platform: string): string {
  const label = devicePlatformLabel(platform);
  return name ? `« ${name} » (${label})` : label;
}
