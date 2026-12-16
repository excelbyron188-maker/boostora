"use client";
import { usePathname } from "next/navigation";

/** The part of the app the person is in. Screens shared by Earners and Advertisers (support, notifications, security) build their links from this. */
export type Area = "/earner" | "/advertiser";
export const useBase = (): Area => (usePathname()?.startsWith("/advertiser") ? "/advertiser" : "/earner");
