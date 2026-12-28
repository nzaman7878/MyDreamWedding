import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicWebsiteView } from "@/components/website/public-website-view";
import { getPublicWeddingWebsite } from "@/modules/website/service";

export const dynamic = "force-dynamic";

export interface PublicWeddingPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PublicWeddingPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const website = await getPublicWeddingWebsite(slug);
    return {
      title: `${website.title} — MyDreamWedding`,
      description: website.welcomeMessage ?? website.description ?? undefined,
    };
  } catch {
    return { title: "Wedding Website Not Found — MyDreamWedding" };
  }
}

export default async function PublicWeddingPage({ params }: PublicWeddingPageProps) {
  const { slug } = await params;

  let website = null;
  try {
    website = await getPublicWeddingWebsite(slug);
  } catch {
    website = null;
  }

  if (!website) {
    notFound();
  }

  return <PublicWebsiteView website={website} />;
}
