import { infoMetadata, InfoPage } from "@/components/info-page";

export const metadata = infoMetadata("cookies");

export default function Page() {
  return <InfoPage slug="cookies" />;
}
