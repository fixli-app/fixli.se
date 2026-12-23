import { landingMetadata, LandingPage } from "@/components/landing-page";

type Props = { params: Promise<{ kategori: string; ort: string }> };

export const generateMetadata = async ({ params }: Props) => landingMetadata(await params);

export default async function Page({ params }: Props) {
  return <LandingPage {...await params} />;
}