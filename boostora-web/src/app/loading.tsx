import { Spinner } from "@/components/ui/states";

export default function Loading() {
  return <div className="grid min-h-[50dvh] place-items-center"><Spinner className="h-7 w-7" /></div>;
}
