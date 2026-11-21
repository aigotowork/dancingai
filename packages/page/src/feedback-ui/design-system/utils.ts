/** @aiPurpose Merge conditional Tailwind classes for canonical primitives. */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** @aiPurpose Resolve compatible utility classes. @aiUsage Use in primitive variants and layout composition. */
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }
