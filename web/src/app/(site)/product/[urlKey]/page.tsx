import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { constructMetadata } from "@/shared/lib/seo/metadata";
import {
  fetchMagentoProductDetailPage,
  getMagentoProductByUrlKey,
} from "@/services/magento/products/productDetail.service";
import JsonLd from "@/shared/lib/seo/JsonLd";
import { buildProductJsonLd } from "@/shared/lib/seo/schema/product";
import { buildProductBreadcrumbJsonLd } from "@/shared/lib/seo/schema/breadcrumb";
import ProductDetailPageView from "@/features/products/components/ProductDetailPage";
import { getProductDetailContent } from "@/features/products/data/productDetailContent";
import { prefetchProductDetailAlankaraCollection } from "@/features/products/services/prefetchProductDetailAlankara";
import { resolveImageSrcString } from "@/shared/utils/image";
import { getProductDisplayPage } from "@/services/product-display/product-display-page.service";
import { getSizeGuideForProduct } from "@/services/size-guide/size-guide.service";
import { isMagentoStockAlertEnabled } from "@/services/magento/config";

/** Product options can change after imports; keep page data fresh between revalidation calls. */
export const revalidate = 60;

type PageParams = {
  urlKey: string;
};

type PageProps = {
  params: Promise<PageParams>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { urlKey } = await params;
  const product = await getMagentoProductByUrlKey(decodeURIComponent(urlKey));

  if (!product) {
    return constructMetadata({
      title: "Product Not Found",
      description: "The requested product could not be found.",
      noIndex: true,
    });
  }

  return constructMetadata({
    title: product.seo.title,
    description: product.seo.description,
    keywords: product.seo.keywords,
    image: resolveImageSrcString(product.image),
    url: product.seo.canonicalUrl,
    canonicalPath: product.seo.canonicalUrl ? undefined : product.seo.canonicalPath,
  });
}

export default async function ProductPage({ params }: PageProps) {
  const { urlKey } = await params;
  const decodedUrlKey = decodeURIComponent(urlKey);
  const [detailPage, productDisplay, alankaraPrefetch] = await Promise.all([
    fetchMagentoProductDetailPage(decodedUrlKey),
    getProductDisplayPage(),
    prefetchProductDetailAlankaraCollection(),
  ]);

  if (!detailPage) {
    notFound();
  }

  const { product, moreForYou } = detailPage;
  const content = getProductDetailContent(product);
  const sizeGuide = await getSizeGuideForProduct(product);

  return (
    <>
      <JsonLd
        data={buildProductBreadcrumbJsonLd({
          name: product.name,
          urlKey: product.urlKey,
          category: product.category,
          categoryUrlKey: product.categoryUrlKey,
        })}
        id={`product-breadcrumb-jsonld-${product.id}`}
      />
      <JsonLd
        data={buildProductJsonLd({
          sku: product.id,
          urlKey: product.urlKey,
          name: product.name,
          description: product.shortDescription || product.description,
          image: product.image,
          images: product.images,
          // The mapper falls back to a bare "Gold" when Magento has no metal data; never publish that guess.
          material: product.metal && product.metal !== "Gold" ? product.metal : undefined,
          price: product.price,
          inStock: product.inStock,
          rating: product.rating,
          reviews: product.reviews,
        })}
        id={`product-jsonld-${product.id}`}
      />
      <ProductDetailPageView
        product={product}
        sizeGuide={sizeGuide}
        stockAlertEnabled={isMagentoStockAlertEnabled()}
        productDisplay={productDisplay}
        heroBannerImage={content.heroBannerImage}
        heroBannerVideo={content.heroBannerVideo}
        moreForYou={moreForYou}
        alankaraPrefetch={alankaraPrefetch}
      />
    </>
  );
}
