export type AdvertiserCampaignAction = "CREATE" | "SUBMIT" | "INCREASE" | "RESUME" | "PAUSE" | "STOP" | "CANCEL";
export function canAdvertiserPerformCampaignAction(status: string, action: AdvertiserCampaignAction): boolean {
  return status !== "RESTRICTED" || action === "PAUSE" || action === "STOP" || action === "CANCEL";
}
