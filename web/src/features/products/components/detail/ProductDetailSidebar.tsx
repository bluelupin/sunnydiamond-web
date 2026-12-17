"use client";

import { useState, useEffect, useRef, useCallback, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AttributeSeparator,
  DetailDarkButton,
  DetailOutlineButton,
  DetailOutlineLink,
  DetailTextLink,
} from "./shared";
import InlineCustomSelect from "@/shared/ui/InlineCustomSelect";
import FormFieldError from "@/shared/ui/FormFieldError";
import { useUiPlatform } from "@/shared/hooks/use-ui-platform";
import { useMobileStickyFooterClearance } from "@/shared/hooks/use-mobile-sticky-footer-clearance";
import { MobileStickyFooterSpacer } from "@/shared/ui/layout/MobileStickyFooterSpacer";
import type { PdpMobilePurchaseBarLayout } from "./pdpMobilePurchaseBar.types";
import { cn } from "@/shared/utils/cn";
import { productNameDisplayClassName } from "@/shared/utils/productNameDisplay";
import { formatJewelleryPrice } from "@/features/jewellery-product/utils/formatPrice";
import type { Product } from "@/features/products/data/products";
import { getProductDetailContent, getProductDetailPricing } from "@/features/products/data/productDetailContent";
import type { ProductDetailContent, ProductDetailPricing } from "@/features/products/types/productDetail";
import type { AddToBagPayload } from "@/features/cart/types/cart.types";
import {
  buildEngravingCartLineOptions,
  isProductEngravingEnabled,
  resolveProductEngravingConfig,
  type EngravingSelection,
} from "@/features/products/constants/engraving";
import { useWishlist } from "@/features/wishlist/context/WishlistContext";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useLoginModal } from "@/features/auth/context/LoginModalContext";
import PlusIcon from "@/assets/Icons/PlusIcon";
import WishlistIcon from "@/assets/Icons/WishlistIcon";
import VanIcon from "@/assets/Icons/VanIcon";
import StoreIcon from "@/assets/Icons/StoreIcon";
import { getDeliveryStoreLocation } from "@/features/products/data/deliveryStoreContent";
import GiftingPanelCheckbox from "@/shared/ui/GiftingPanelCheckbox";
import { GiftingCheckboxLabelRow } from "@/shared/ui/GiftingCheckboxLabelRow";
import Reveal from "@/shared/Animation/Reveal";
import ProductDetailAccordions from "./ProductDetailAccordions";
import NotifyWhenAvailableButton from "./NotifyWhenAvailableButton";
import type { NormalizedSizeGuide } from "@/services/size-guide/size-guide.types";
import type { NormalizedProductDisplayPage } from "@/services/product-display/product-display-page.service";
import { getRingSizeOptions } from "@/features/products/utils/ringSizeOptions.utils";
import { isMetalColorSelectable } from "@/features/products/utils/metalColorOptions.utils";
import {
  applySelectedSizeVariant,
  findConfigurableVariantForMetal,
  getConfigurableOptionUidsForCartItem,
} from "@/features/products/utils/productVariant.utils";
import {
  resolveHereForYouButtonVariant,
  PDP_HERE_FOR_YOU_ANCHOR,
  resolveHereForYouPanelAction,
  resolvePersonaliseButtonVariant,
  type HereForYouPanelAction,
} from "@/features/products/utils/hereForYouCardActions";
import type { NormalizedProductDisplayCardButton } from "@/services/product-display/product-display-page.types";
import { isAboveOnlineOrderLimit } from "@/features/checkout/constants/onlineOrderLimit";
import { STORE_VISIT_FORM_TAG } from "@/services/forms/product-form.service";

const MetalEngravingPanel = dynamic(() => import("./MetalEngravingPanel"), { ssr: false });
const RingSizeChartPanel = dynamic(() => import("./RingSizeChartPanel"), { ssr: false });
const DeliveryStoreJourneyPanel = dynamic(() => import("./DeliveryStoreJourneyPanel"), {
  ssr: false,
});
const BookStoreVisitPanel = dynamic(() => import("./BookStoreVisitPanel"), { ssr: false });
const ScheduleVideoCallPanel = dynamic(() => import("./ScheduleVideoCallPanel"), { ssr: false });
const TryAtHomePanel = dynamic(() => import("./TryAtHomePanel"), { ssr: false });
const PersonaliseProductPanel = dynamic(() => import("./PersonaliseProductPanel"), { ssr: false });
const PriceBreakupPanel = dynamic(() => import("./PriceBreakupPanel"), { ssr: false });

/** Login reloads the page, so the panel to reopen travels in the return URL. */
const PENDING_PANEL_QUERY_KEY = "openPanel";

type PendingHereForYouPanel = "video-call" | "try-at-home";

function readPendingHereForYouPanelFromUrl(): PendingHereForYouPanel | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get(PENDING_PANEL_QUERY_KEY);
  return value === "video-call" || value === "try-at-home" ? value : null;
}

/**
 * The sidebar is sticky and taller than the viewport on md+, so one window scroll can leave the
 * section where it was; keep scrolling by the remaining offset until it is centred.
 */
function scrollHereForYouSectionIntoView(): void {
  const section = document.getElementById(PDP_HERE_FOR_YOU_ANCHOR);
  if (!section) return;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const rect = section.getBoundingClientRect();
    const offset = rect.top - (window.innerHeight - rect.height) / 2;
    if (Math.abs(offset) < 2) return;

    const previousScrollY = window.scrollY;
    window.scrollBy({ top: offset, left: 0, behavior: "instant" });
    if (window.scrollY === previousScrollY) return;
  }
}

/** After the login reload, gallery images and CMS blocks keep growing the page; re-centre as they land. */
function keepHereForYouSectionInView(durationMs: number): void {
  scrollHereForYouSectionIntoView();

  const observer = new ResizeObserver(() => scrollHereForYouSectionIntoView());
  observer.observe(document.body);

  const userScrollEvents = ["wheel", "touchmove", "keydown"] as const;
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timeoutId);
    userScrollEvents.forEach((type) => window.removeEventListener(type, stop));
  };
  const timeoutId = window.setTimeout(stop, durationMs);
  userScrollEvents.forEach((type) => window.addEventListener(type, stop, { passive: true }));
}

function clearPendingHereForYouPanelFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(PENDING_PANEL_QUERY_KEY)) return;
  url.searchParams.delete(PENDING_PANEL_QUERY_KEY);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

type ProductDetailSidebarProps = {
  product: Product;
  /** Variant-aware product used for price/image panels (falls back to `product`). */
  displayProduct?: Product;
  content: ProductDetailContent;
  pricing: ProductDetailPricing;
  selectedMetal?: string;
  preferredPurities?: readonly string[];
  onSelectedMetalChange?: (metalId: string) => void;
  sizeGuide?: NormalizedSizeGuide | null;
  productDisplay: NormalizedProductDisplayPage;
  /** Server-read MAGENTO_STOCK_ALERT deploy gate for the notify-me action. */
  stockAlertEnabled?: boolean;
  onAddToBag: (payload: AddToBagPayload) => void | Promise<void>;
  initialRingSize?: string;
  initialEngravingSelection?: EngravingSelection | null;
  initialIsGift?: boolean;
  addToBagLabel?: string;
  /** When set (PDP page shell), shares measured clearance with below-the-fold sections. */
  mobilePurchaseBar?: PdpMobilePurchaseBarLayout;
  children?: (sections: {
    purchase: ReactNode;
    details: ReactNode;
    panels: ReactNode;
  }) => ReactNode;
};

const ProductDetailSidebar = ({
  product,
  displayProduct = product,
  content,
  pricing,
  selectedMetal: selectedMetalProp,
  preferredPurities = [],
  onSelectedMetalChange,
  sizeGuide = null,
  productDisplay,
  stockAlertEnabled = false,
  onAddToBag,
  initialRingSize,
  initialEngravingSelection = null,
  initialIsGift = false,
  addToBagLabel = "Add to Bag",
  mobilePurchaseBar,
  children,
}: ProductDetailSidebarProps) => {
  const { windows } = useUiPlatform();
  const internalPurchaseBar = useMobileStickyFooterClearance();
  const footerRef = mobilePurchaseBar?.footerRef ?? internalPurchaseBar.footerRef;
  const clearancePx = mobilePurchaseBar?.clearancePx ?? internalPurchaseBar.clearancePx;
  const [selectedMetalInternal, setSelectedMetalInternal] = useState(
    () => selectedMetalProp ?? content.metalColors[0]?.id ?? "",
  );
  const selectedMetal = selectedMetalProp ?? selectedMetalInternal;
  const setSelectedMetal = onSelectedMetalChange ?? setSelectedMetalInternal;
  const [ringSize, setRingSize] = useState<string>(() => initialRingSize ?? "");
  const [ringSizeError, setRingSizeError] = useState<string | null>(null);
  const ringSizeSectionRef = useRef<HTMLDivElement>(null);
  const [engravingSelection, setEngravingSelection] = useState<EngravingSelection | null>(
    () => initialEngravingSelection,
  );
  const hasHydratedEngravingRef = useRef(initialEngravingSelection != null);
  const [isEngravingOpen, setIsEngravingOpen] = useState(false);
  const [isRingSizeChartOpen, setIsRingSizeChartOpen] = useState(false);
  const [isDeliveryStoreOpen, setIsDeliveryStoreOpen] = useState(false);
  const [isGift, setIsGift] = useState(false);
  const [zipCode, setZipCode] = useState("122002");
  const [isVideoCallOpen, setIsVideoCallOpen] = useState(false);
  const [isTryAtHomeOpen, setIsTryAtHomeOpen] = useState(false);
  const [isPersonaliseOpen, setIsPersonaliseOpen] = useState(false);
  const [isPriceBreakupOpen, setIsPriceBreakupOpen] = useState(false);
  const [isAddingToBag, setIsAddingToBag] = useState(false);
  const [isHighValueVisitOpen, setIsHighValueVisitOpen] = useState(false);
  const pathname = usePathname() ?? "/";
  const { status } = useAuth();
  const { openLoginModal } = useLoginModal();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(product.id);
  const [optimisticWishlisted, setOptimisticWishlisted] = useState<boolean | null>(null);
  const displayedWishlisted = optimisticWishlisted ?? wishlisted;
  const engravingConfig = resolveProductEngravingConfig(product);
  const engravingEnabled = isProductEngravingEnabled(engravingConfig);
  const sizeOptions = getRingSizeOptions(product, sizeGuide, selectedMetal, preferredPurities);
  const sizeLabels = sizeOptions.map(option => option.label);
  const unavailableSizes = sizeOptions.filter(option => !option.inStock).map(option => option.label);
  const selectedSize = sizeOptions.find(option => option.label === ringSize);
  const sizeDisplayProduct = applySelectedSizeVariant(displayProduct, selectedSize?.variant);
  const deliveryStore = getDeliveryStoreLocation(sizeDisplayProduct.storeCode);
  const sizePricing = selectedSize?.variant
    ? getProductDetailPricing(sizeDisplayProduct)
    : pricing;
  const isHighValueProduct = isAboveOnlineOrderLimit(sizePricing.price);
  const sizeContent = selectedSize?.variant
    ? getProductDetailContent(sizeDisplayProduct)
    : content;
  const showSizeSelector = sizeLabels.length > 0;
  const metalColorSelectable = isMetalColorSelectable(product);
  const showMetalColor = content.metalColors.length > 0;
  const { strip, findYourSizeLabel, hereForYou, personalise } = productDisplay;
  const showBenefitsStrip = strip.items.length > 0 && strip.title.trim().length > 0;
  const showStripTnc = strip.tnc.label.trim().length > 0 && strip.tnc.href.trim().length > 0;
  const showFindYourSizeLink = findYourSizeLabel.trim().length > 0;
  const [pendingHereForYouPanel, setPendingHereForYouPanel] =
    useState<PendingHereForYouPanel | null>(readPendingHereForYouPanelFromUrl);

  const openHereForYouPanel = useCallback(
    (action: HereForYouPanelAction) => {
      if (action === "video-call" || action === "try-at-home") {
        if (status !== "authenticated") {
          setPendingHereForYouPanel(action);
          openLoginModal({ returnUrl: `${pathname}?${PENDING_PANEL_QUERY_KEY}=${action}` });
          return;
        }

        if (action === "video-call") {
          setIsVideoCallOpen(true);
        } else {
          setIsTryAtHomeOpen(true);
        }
        return;
      }

      if (action === "personalise") {
        setIsPersonaliseOpen(true);
      }
    },
    [openLoginModal, pathname, status],
  );

  useEffect(() => {
    setOptimisticWishlisted(null);
  }, [wishlisted]);

  useEffect(() => {
    if (status !== "authenticated" || !pendingHereForYouPanel) {
      return;
    }

    if (readPendingHereForYouPanelFromUrl()) {
      keepHereForYouSectionInView(3000);
    }

    if (pendingHereForYouPanel === "video-call") {
      setIsVideoCallOpen(true);
    } else {
      setIsTryAtHomeOpen(true);
    }
    setPendingHereForYouPanel(null);
    clearPendingHereForYouPanelFromUrl();
  }, [pendingHereForYouPanel, status]);

  const renderHereForYouButton = (button: NormalizedProductDisplayCardButton, index: number) => {
    const panelAction = resolveHereForYouPanelAction(button.modalTag);
    const handlePanelOpen = panelAction ? () => openHereForYouPanel(panelAction) : undefined;
    const linkTarget = button.openInNewTab ? "_blank" : undefined;
    const linkRel = button.openInNewTab ? "noopener noreferrer" : undefined;
    const key = `${button.label}-${index}`;
    const variant = resolveHereForYouButtonVariant(button.modalTag, button.style);

    if (variant === "primary") {
      if (handlePanelOpen) {
        return (
          <DetailDarkButton key={key} onClick={handlePanelOpen} className="uppercase hover:!border-transparent" style={{ borderColor: "transparent" }}>
            {button.label}
          </DetailDarkButton>
        );
      }

      if (button.url) {
        return (
          <Link
            key={key}
            href={button.url}
            target={linkTarget}
            rel={linkRel}
            className="btn-dark-slide inline-flex h-14 w-full items-center justify-center border border-black px-7 font-gill text-sm uppercase leading-110 text-white"
          >
            {button.label}
          </Link>
        );
      }

      return null;
    }

    if (handlePanelOpen || button.url) {
      return (
        <DetailTextLink
          key={key}
          href={button.url}
          onClick={handlePanelOpen}
          target={linkTarget}
          rel={linkRel}
          className="self-start uppercase"
        >
          {button.label}
        </DetailTextLink>
      );
    }

    return null;
  };

  const renderPersonaliseButton = (button: NormalizedProductDisplayCardButton, index: number) => {
    const panelAction = resolveHereForYouPanelAction(button.modalTag);
    const handlePanelOpen = panelAction ? () => openHereForYouPanel(panelAction) : undefined;
    const linkTarget = button.openInNewTab ? "_blank" : undefined;
    const linkRel = button.openInNewTab ? "noopener noreferrer" : undefined;
    const key = `${button.label}-${index}`;
    const variant = resolvePersonaliseButtonVariant(button.modalTag, button.style);
    const buttonClassName = "w-fit uppercase hover:!border-neutral300";

    if (variant === "outline") {
      if (handlePanelOpen) {
        return (
          <DetailOutlineButton key={key} onClick={handlePanelOpen} className={buttonClassName}>
            {button.label}
          </DetailOutlineButton>
        );
      }

      if (button.url) {
        return (
          <DetailOutlineLink key={key} href={button.url} className={buttonClassName}>
            {button.label}
          </DetailOutlineLink>
        );
      }

      return null;
    }

    if (variant === "primary") {
      if (handlePanelOpen) {
        return (
          <DetailDarkButton key={key} onClick={handlePanelOpen} className={buttonClassName}>
            {button.label}
          </DetailDarkButton>
        );
      }

      if (button.url) {
        return (
          <Link
            key={key}
            href={button.url}
            target={linkTarget}
            rel={linkRel}
            className="btn-dark-slide inline-flex h-14 w-fit items-center justify-center border border-black px-7 font-gill text-sm uppercase leading-110 text-white"
          >
            {button.label}
          </Link>
        );
      }

      return null;
    }

    if (handlePanelOpen || button.url) {
      return (
        <DetailTextLink
          key={key}
          href={button.url}
          onClick={handlePanelOpen}
          target={linkTarget}
          rel={linkRel}
          className={cn("self-start", buttonClassName)}
        >
          {button.label}
        </DetailTextLink>
      );
    }

    return null;
  };

  useEffect(() => {
    setRingSize(initialRingSize ?? "");
    setIsGift(initialIsGift);
    setRingSizeError(null);
    if (!onSelectedMetalChange) {
      setSelectedMetalInternal(content.metalColors[0]?.id ?? "");
    }
  }, [
    product,
    content.metalColors,
    onSelectedMetalChange,
    initialRingSize,
    initialIsGift,
  ]);

  useEffect(() => {
    hasHydratedEngravingRef.current = initialEngravingSelection != null;
    setEngravingSelection(initialEngravingSelection);
    // Cart-driven engraving updates must not overwrite text the shopper just saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  useEffect(() => {
    if (initialEngravingSelection == null) {
      return;
    }

    // Late cart hydration (edit from bag): apply when local state is still empty.
    if (hasHydratedEngravingRef.current && engravingSelection?.text?.trim()) {
      return;
    }

    setEngravingSelection(initialEngravingSelection);
    hasHydratedEngravingRef.current = true;
  }, [initialEngravingSelection, engravingSelection?.text]);

  const activeMetal = content.metalColors.find((color) => color.id === selectedMetal);
  const configurableOptionUids = getConfigurableOptionUidsForCartItem(
    product,
    selectedMetal,
    ringSize || undefined,
    selectedSize?.variant,
    preferredPurities,
  );

  // Notify-me watches the SKU whose stock the shopper is actually seeing: the
  // selected metal variant when one exists, else the parent product.
  const selectedVariantSku = findConfigurableVariantForMetal(
    product,
    selectedMetal,
    preferredPurities,
  )?.sku?.trim();
  const stockAlertSku = selectedVariantSku || product.id;
  const soldOutLimitedEdition = Boolean(product.isLimitedEdition && (showSizeSelector ? selectedSize && !selectedSize.inStock : !sizeDisplayProduct.inStock));
  const showNotifyWhenAvailable = stockAlertEnabled && !soldOutLimitedEdition && !sizeDisplayProduct.inStock;
  const addingToBagLabel = addToBagLabel === "Update Bag" ? "Updating…" : "Adding…";

  const scrollToRingSizeField = useCallback(() => {
    const section = ringSizeSectionRef.current;
    if (!section) {
      return;
    }

    requestAnimationFrame(() => {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
      const trigger = section.querySelector<HTMLElement>("button,[role='combobox']");
      trigger?.focus({ preventScroll: true });
    });
  }, []);

  const handleAddToBagClick = async () => {
    if (isAddingToBag || soldOutLimitedEdition) return;

    if (showSizeSelector && !ringSize.trim()) {
      setRingSizeError(
        `Please select a ${(sizeGuide?.sizeFieldLabel ?? "size").trim().toLowerCase()}.`,
      );
      scrollToRingSizeField();
      return;
    }

    if (showSizeSelector && (!selectedSize || !selectedSize.inStock)) {
      setRingSizeError("This size is out of stock. Please choose another size.");
      scrollToRingSizeField();
      return;
    }

    setIsAddingToBag(true);
    try {
      await onAddToBag({
        product: displayProduct,
        options: {
          metal: activeMetal?.label,
          ringSize: ringSize || undefined,
          ...(engravingEnabled && engravingConfig
            ? buildEngravingCartLineOptions(engravingConfig, engravingSelection)
            : {}),
          isGift,
        },
        ...(configurableOptionUids.length > 0 ? { configurableOptionUids } : {}),
        productCustomOptions: product.customOptions,
      });
    } finally {
      setIsAddingToBag(false);
    }
  };

  const renderPurchaseActionsBar = (layout: "desktop" | "mobileSticky") => {
    const isMobileSticky = layout === "mobileSticky";

    return (
      <div className="flex w-full flex-col gap-4">
        <div className="flex w-full items-end justify-between gap-4">
          <div
            className={cn(
              "flex shrink-0 items-center font-gill leading-110 text-darkblack",
              isMobileSticky ? "gap-0 text-xl font-normal" : "gap-3 text-xl md:text-2xl",
            )}
          >
            <span>₹{formatJewelleryPrice(sizePricing.price)}</span>
          </div>
          {sizePricing.breakup ? (
            <DetailTextLink onClick={() => setIsPriceBreakupOpen(true)} className="shrink-0 uppercase">
              View Price Breakup
            </DetailTextLink>
          ) : null}
        </div>

        <div className="flex w-full gap-2">
          {showNotifyWhenAvailable ? (
            <NotifyWhenAvailableButton key={stockAlertSku} sku={stockAlertSku} />
          ) : isHighValueProduct ? (
            <DetailDarkButton
              className="h-14 min-h-14 flex-1 px-7 uppercase"
              onClick={() => setIsHighValueVisitOpen(true)}
              disabled={soldOutLimitedEdition}
            >
              {soldOutLimitedEdition ? "Out of Stock" : "Enquire / Book an Appointment"}
            </DetailDarkButton>
          ) : (
            <DetailDarkButton
              className="h-14 min-h-14 flex-1 px-7 uppercase disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                void handleAddToBagClick();
              }}
              disabled={isAddingToBag || soldOutLimitedEdition}
            >
              {soldOutLimitedEdition ? "Out of Stock" : isAddingToBag ? addingToBagLabel : addToBagLabel}
            </DetailDarkButton>
          )}
          <button
            type="button"
            aria-label={displayedWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            aria-pressed={displayedWishlisted}
            onClick={() => {
              setOptimisticWishlisted(!displayedWishlisted);
              toggleWishlist(product.id);
            }}
            className="inline-flex size-14 shrink-0 items-center justify-center bg-aboutInactive"
          >
            <WishlistIcon
              filled={displayedWishlisted}
              className={cn(
                "size-6 transition-colors duration-200",
                displayedWishlisted ? "text-linkGold" : "text-darkblack",
              )}
            />
          </button>
        </div>
      </div>
    );
  };

  const purchaseSection = (
    <div className="flex flex-col gap-10 px-4 pt-8 md:pt-6 md:px-0 lg:pt-0">
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-4">
            <ul className="m-0 flex list-none flex-wrap items-center gap-3 p-0">
              {sizeContent.attributes.slice(0, 3).map((attribute, index, attributes) => (
                <li key={attribute} className="flex items-center gap-3">
                  {index > 0 ? (
                    <AttributeSeparator className={cn(!windows && "-translate-y-0.5")}
                    // className={index === attributes.length - 1 ? "max-xl:hidden max-md:block max-sm:hidden" : undefined}
                    />
                  ) : null}
                  <span className={cn("font-gill text-base font-light leading-110 text-neutral500")}>
                    {attribute}
                  </span>
                </li>
              ))}
            </ul>
            <h1
              className={cn(
                "font-larken text-2xl font-light leading-110 text-darkblack lg:text-32",
                productNameDisplayClassName,
              )}
            >
              {product.name}
            </h1>
          </header>

          {showMetalColor ? (
            <div className="flex flex-col gap-4">
              <p className="font-gill text-base leading-110 text-darkblack">Metal Color</p>
              <div className="flex items-start gap-6">
                {content.metalColors.map((metal) => {
                  const isSelected = selectedMetal === metal.id;
                  return (
                    <div key={metal.id} className="flex w-[51px] shrink-0 flex-col items-center gap-2">
                      {metalColorSelectable ? (
                        <button
                          type="button"
                          aria-label={metal.label}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedMetal(metal.id)}
                          className={cn(
                            "size-51 shrink-0",
                            isSelected && "border-2 border-darkblack",
                          )}
                          style={{ backgroundColor: metal.color }}
                        />
                      ) : (
                        <div
                          aria-label={metal.label}
                          className="size-51 shrink-0 border-2 border-darkblack"
                          style={{ backgroundColor: metal.color }}
                        />
                      )}
                      <p
                        className={cn(
                          "w-full text-left font-gill text-base leading-110 text-neutral500",
                          !isSelected && "invisible",
                        )}
                        aria-hidden={!isSelected}
                      >
                        {metal.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          {(showSizeSelector || (engravingEnabled && engravingConfig)) ? (
            <div className="flex flex-col gap-6">
              {showSizeSelector ? (
                <div
                  ref={ringSizeSectionRef}
                  className="flex scroll-mt-28 flex-col gap-2"
                  style={{ scrollMarginBottom: clearancePx }}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-gill text-base leading-normal tracking-normal text-darkblack">
                      {sizeGuide?.sizeFieldLabel ?? "Size"}
                    </p>
                    {showFindYourSizeLink ? (
                      <DetailTextLink onClick={() => setIsRingSizeChartOpen(true)} className="uppercase">
                        {findYourSizeLabel}
                      </DetailTextLink>
                    ) : null}
                  </div>
                  <InlineCustomSelect
                    id="product-ring-size"
                    label={sizeGuide?.sizeFieldLabel ?? "Size"}
                    labelClassName="sr-only"
                    value={ringSize}
                    options={sizeLabels}
                    unavailableOptions={unavailableSizes}
                    placeholder="Select"
                    invalid={ringSizeError != null}
                    onChange={(value) => {
                      if (value && unavailableSizes.includes(value)) {
                        return;
                      }
                      setRingSize(value);
                      if (value) {
                        setRingSizeError(null);
                      }
                    }}
                    triggerClassName="rounded-none border-0 bg-aboutInactive px-3 text-base text-darkblack"
                    placeholderClassName="font-normal text-gray600"
                    listClassName="bg-aboutInactive"
                    optionClassName="text-base"
                  />
                  <FormFieldError message={ringSizeError ?? undefined} />
                </div>
              ) : null}
              {engravingEnabled && engravingConfig ? (
                <button
                  type="button"
                  onClick={() => setIsEngravingOpen(true)}
                  className="flex h-14 items-center justify-between gap-4 bg-aboutInactive p-3 text-left"
                >
                  <span className="font-gill text-base leading-110 text-darkblack">
                    {engravingSelection?.text ?? "Metal Engraving (Optional)"}
                  </span>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0 text-darkblack">
                    <path d="M4 12.25H20.5" stroke="#0A0A0A" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M12.25 4V20.5" stroke="#0A0A0A" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="hidden md:block">{renderPurchaseActionsBar("desktop")}</div>

        <label className="flex cursor-pointer flex-col gap-3 bg-aboutInactive p-4">
          <GiftingCheckboxLabelRow
            gap={2}
            checkbox={
              <GiftingPanelCheckbox
                id="pdp-mark-as-gift"
                checked={isGift}
                onChange={setIsGift}
                aria-label="Mark this as a gift"
              />
            }
            label="Mark this as a gift"
          />
          <span className="font-gill text-base font-light leading-110 text-darkblack">
            Make this a special with a gift bag and a personalized message.
          </span>
        </label>

        <div className="flex flex-col gap-4">
          <p className="font-gill text-base leading-110 text-darkblack">Delivery and Stores</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={zipCode}
              onChange={(event) => setZipCode(event.target.value)}
              aria-label="Delivery zip code"
              className="h-14 min-w-0 flex-1 border border-aboutInactive bg-aboutInactive px-6 font-gill text-base text-darkblack outline-none"
            />
            <DetailDarkButton className="w-auto shrink-0 px-7 uppercase">Check</DetailDarkButton>
          </div>
          <div className="flex flex-col gap-3">
            <div className="grid w-full grid-cols-[24px_minmax(0,1fr)] items-center gap-x-2">
              <VanIcon className={cn(
                "flex size-6 items-center justify-center leading-none",
                !windows && "-translate-y-0.5",
              )} />
              <p className="m-0 min-w-0 self-center font-gill text-base font-light leading-110 text-darkblack">
                Delivery date to be confirmed
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <StoreIcon className={cn(
                "flex size-6 shrink-0 items-center justify-center leading-none",
                !windows && "-translate-y-0.5",
              )} />
              <p className="m-0 font-gill text-base font-light leading-110 text-darkblack">
                {deliveryStore ? "Available now at nearest store" : "In-store availability unconfirmed"}
              </p>
              {deliveryStore ? (
                <DetailTextLink onClick={() => setIsDeliveryStoreOpen(true)} className="self-center">
                  {deliveryStore.name}
                </DetailTextLink>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const detailsSection = (
    <div className="flex flex-col gap-10 px-4 md:px-0 md:pb-12 lg:px-0 !pb-0">
      {showBenefitsStrip ? (
        <section aria-label="Shopping benefits" className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-gill md:text-2xl text-xl leading-110 text-darkblack">{strip.title}</h2>
            {showStripTnc ? (
              <DetailTextLink
                href={strip.tnc.href}
                target={strip.tnc.openInNewTab ? "_blank" : undefined}
                rel={strip.tnc.openInNewTab ? "noopener noreferrer" : undefined}
              >
                {strip.tnc.label} 
              </DetailTextLink>
            ) : null}
          </div>
          <Reveal direction="up">
            <ul className="m-0 flex list-none flex-col bg-benefitSurface p-0 max-md:-mx-4 max-md:gap-6 max-md:px-4 max-md:py-10 md:max-desktop:portrait:gap-6 md:max-desktop:portrait:p-6 md:landscape:flex-row md:landscape:items-stretch md:landscape:gap-4 md:landscape:p-3 lg:landscape:p-6 lg:landscape:gap-4">
              {strip.items.flatMap((benefit, index) => {
                const item = (
                  <li
                    key={benefit.label}
                    className={cn(
                      "flex w-full shrink-0 flex-col items-center justify-center text-center",
                      "max-md:gap-2 max-md:px-3 max-md:py-4",
                      "md:max-desktop:portrait:gap-2 md:max-desktop:portrait:px-3 md:max-desktop:portrait:py-4",
                      "md:landscape:h-136 md:landscape:flex-1 md:landscape:gap-2 md:landscape:p-2",
                      index > 0 && "md:landscape:border-l-[0.5px] md:landscape:border-neutral300 border-gray600",
                    )}
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center">
                      <Image
                        src={benefit.icon}
                        alt=""
                        width={40}
                        height={40}
                        aria-hidden
                        className="size-10 object-contain"
                      />
                    </div>
                    <span className="font-gill text-base leading-110 text-darkblack">
                      <span className="md:landscape:hidden">{benefit.mobileLabel}</span>
                      <span className="hidden md:landscape:block">
                        {benefit.lines.map((line, lineIndex) => (
                          <span key={`${benefit.label}-${lineIndex}`} className="block">
                            {line}
                          </span>
                        ))}
                      </span>
                    </span>
                  </li>
                );

                if (index === 0) return [item];

                return [
                  <li
                    key={`${benefit.label}-divider`}
                    role="presentation"
                    aria-hidden
                    className="block h-[0.5px] min-h-[0.5px] w-full shrink-0 bg-[#999999] p-0 md:landscape:hidden"
                  />,
                  item,
                ];
              })}
            </ul>
          </Reveal>
        </section>
      ) : null}

      {hereForYou.isActive ? (
        <section
          id={PDP_HERE_FOR_YOU_ANCHOR}
          aria-label="Customer support"
          className="flex items-center overflow-hidden bg-supportSurface md:px-6 px-4 py-6"
        >
          <Reveal direction="up" className="flex max-w-358 flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h2 className="font-larken md:text-2xl text-xl font-light leading-110 text-darkblack">
                {hereForYou.title}
              </h2>
              <p className="font-gill text-base font-light leading-110 text-darkblack">
                {hereForYou.subtitle}
              </p>
            </div>
            {hereForYou.buttons.length > 0 ? (
              <div className="flex w-fit flex-col gap-4">
                {hereForYou.buttons.map(renderHereForYouButton)}
              </div>
            ) : null}
          </Reveal>
        </section>
      ) : null}

      <ProductDetailAccordions items={sizeContent.accordions} />

      {personalise.isActive ? (
        <section
          aria-label="Personalisation"
          className={cn(
            "flex overflow-hidden bg-chalkCard pr-0",
            "items-end justify-between pl-4 py-6",
            "max-md:mx-0 max-md:flex-row max-md:items-end max-md:justify-between max-md:pl-4 max-md:py-6",
            "md:max-lg:portrait:flex-col md:max-lg:portrait:items-stretch md:max-lg:portrait:justify-start md:max-lg:portrait:gap-6 md:max-lg:portrait:py-8 md:max-lg:portrait:pl-6 md:max-lg:portrait:mx-0",
            "md:landscape:flex-row md:landscape:items-stretch md:landscape:justify-between md:landscape:gap-4 md:landscape:py-6 md:landscape:pl-6 md:landscape:mx-0",
            "lg:flex-row lg:items-stretch lg:justify-between lg:gap-4 lg:py-6 lg:pl-6",
            "desktop:min-h-260 desktop:items-end desktop:gap-0 desktop:py-6",
          )}
        >
          <div
            className={cn(
              "flex shrink-0 flex-col md:gap-10 gap-6",
              "max-w-[276px]",
              "max-md:min-w-0 max-md:max-w-[276px] max-md:mr-0",
              "md:max-lg:portrait:max-w-none md:max-lg:portrait:mr-0 md:max-lg:portrait:flex-none",
              "md:landscape:min-w-0 md:landscape:flex-1 md:landscape:justify-center md:landscape:py-2 md:landscape:max-w-[54%]",
              "lg:min-w-0 lg:flex-1 lg:justify-center lg:py-2 lg:max-w-[54%]",
              "desktop:max-w-280 desktop:justify-start desktop:gap-10 desktop:py-0",
            )}
          >
            <div className="flex flex-col gap-3">
              <h2 className="font-larken text-xl font-light leading-110 text-darkblack md:max-lg:portrait:whitespace-normal lg:whitespace-normal desktop:w-max desktop:whitespace-nowrap desktop:text-2xl">
                {personalise.title}
              </h2>
              <p className="font-gill text-sm font-light leading-110 text-darkblack max-md:max-w-[220px] lg:text-base md:max-lg:portrait:max-w-none">
                {personalise.subtitle}
              </p>
            </div>
            {personalise.buttons.length > 0 ? (
              <div className="flex flex-col gap-3">
                {personalise.buttons.map(renderPersonaliseButton)}
              </div>
            ) : null}
          </div>
          <div
            className={cn(
              "relative shrink-0 overflow-hidden",
              "h-[118px] w-[177px]",
              "max-md:h-[118px] max-sm:h-auto max-md:w-[177px] max-sm:w-[107px] max-md:flex-none",
              "md:max-lg:portrait:aspect-[322/213] md:max-lg:portrait:h-auto md:max-lg:portrait:w-full md:max-lg:portrait:flex-none",
              "md:landscape:ml-auto md:landscape:h-auto md:landscape:min-h-[200px] md:landscape:w-auto md:landscape:min-w-[160px] md:landscape:max-w-[46%] md:landscape:flex-1 md:landscape:self-stretch",
              "lg:ml-auto lg:h-auto lg:min-h-[200px] lg:w-auto lg:min-w-[160px] lg:max-w-[46%] lg:flex-1 lg:self-stretch",
              "desktop:h-[213px] desktop:w-[322px] desktop:min-h-0 desktop:min-w-0 desktop:max-w-none desktop:flex-none desktop:self-auto",
            )}
          >
            {personalise.imageSrc ? (
              <Image
                src={personalise.imageSrc}
                alt=""
                width={322}
                height={213}
                aria-hidden
                className="size-full object-cover object-center max-md:object-[center_15%] md:max-lg:portrait:object-[center_15%] md:landscape:object-[center_20%] lg:object-[center_20%] desktop:object-[center_-4%]"
                sizes="(max-width: 767px) 177px, (max-width: 1023px) 100vw, 322px"
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {mobilePurchaseBar ? null : <MobileStickyFooterSpacer height={clearancePx} />}
    </div>
  );

  const mobilePurchaseStickyFooter = (
    <div ref={footerRef} className="fixed inset-x-0 bottom-0 z-40 md:hidden">
      {/* Figma 4903:34207 — mobile PDP purchase bar */}
      <div
        className="border-t border-neutral300 bg-white px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] [border-top-width:0.5px]"
        aria-label="Purchase actions"
      >
        {renderPurchaseActionsBar("mobileSticky")}
      </div>
    </div>
  );

  const panels = (
    <>
      {isEngravingOpen && engravingEnabled && engravingConfig ? (
        <MetalEngravingPanel
          open={isEngravingOpen}
          onClose={() => setIsEngravingOpen(false)}
          previewImage={engravingConfig.previewImage}
          categorySlug={product.categorySlug}
          fonts={engravingConfig.fonts}
          maxCharacters={engravingConfig.maxCharacters}
          initialValue={engravingSelection}
          onSave={setEngravingSelection}
        />
      ) : null}

      {isRingSizeChartOpen ? (
        <RingSizeChartPanel open onClose={() => setIsRingSizeChartOpen(false)} guide={sizeGuide} />
      ) : null}

      {isDeliveryStoreOpen && deliveryStore ? (
        <DeliveryStoreJourneyPanel
          open
          onClose={() => setIsDeliveryStoreOpen(false)}
          store={deliveryStore}
          product={sizeDisplayProduct}
        />
      ) : null}

      {isHighValueVisitOpen ? (
        <BookStoreVisitPanel
          open
          onClose={() => setIsHighValueVisitOpen(false)}
          submissionFormTag={STORE_VISIT_FORM_TAG}
          productName={sizeDisplayProduct.name}
          productId={sizeDisplayProduct.id}
          submissionProduct={sizeDisplayProduct}
        />
      ) : null}

      {isVideoCallOpen ? (
        <ScheduleVideoCallPanel
          open
          onClose={() => setIsVideoCallOpen(false)}
          product={sizeDisplayProduct}
        />
      ) : null}

      <TryAtHomePanel
        open={isTryAtHomeOpen}
        onClose={() => setIsTryAtHomeOpen(false)}
        product={sizeDisplayProduct}
      />

      {isPersonaliseOpen ? (
        <PersonaliseProductPanel
          open
          onClose={() => setIsPersonaliseOpen(false)}
          product={sizeDisplayProduct}
        />
      ) : null}

      {isPriceBreakupOpen && sizePricing.breakup ? (
        <PriceBreakupPanel
          open
          onClose={() => setIsPriceBreakupOpen(false)}
          productName={sizeDisplayProduct.name}
          productImage={sizeDisplayProduct.image}
          metalLabel={activeMetal?.label}
          ringSize={ringSize || undefined}
          pricing={sizePricing}
        />
      ) : null}
    </>
  );

  if (children) {
    return (
      <>
        {children({ purchase: purchaseSection, details: detailsSection, panels })}
        {mobilePurchaseStickyFooter}
        {panels}
      </>
    );
  }

  return (
    <aside className="flex flex-col gap-10">
      {purchaseSection}
      {detailsSection}
      {mobilePurchaseStickyFooter}
      {panels}
    </aside>
  );
};

export default ProductDetailSidebar;
