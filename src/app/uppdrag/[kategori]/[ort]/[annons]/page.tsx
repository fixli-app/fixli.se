import { listingMetadata, ListingPage, type ListingParams } from "@/components/listing-page";

type Props = { params: ListingParams };

export const generateMetadata = ({ params }: Props) => listingMetadata(params);

export default function Page({ params }: Props) {
  return <ListingPage params={params} base="uppdrag" />;
}