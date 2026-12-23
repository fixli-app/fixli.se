import { infoMetadata, InfoPage } from "@/components/info-page";

export const metadata = infoMetadata("om");

export default function Page() {
  return <InfoPage slug="om" />;
}
