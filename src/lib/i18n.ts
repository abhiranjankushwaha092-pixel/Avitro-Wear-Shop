import type { Language } from '../types/avitro';

export const TRANSLATIONS: Record<
  Language,
  {
    brandTagline: string;
    navHome: string;
    navShop: string;
    navCustom: string;
    navTrack: string;
    navAccount: string;
    navAdmin: string;
    heroHeadline: string;
    heroSub: string;
    shopNow: string;
    customPrintingCta: string;
    searchPlaceholder: string;
    featuredProducts: string;
    newArrivals: string;
    bestSellers: string;
    shopByCategory: string;
    customSectionTitle: string;
    customSectionSub: string;
    whyChooseTitle: string;
    reviewsTitle: string;
    newsletterTitle: string;
    newsletterSub: string;
    subscribe: string;
    addToCart: string;
    outOfStock: string;
    sizeGuide: string;
    cartTitle: string;
    checkout: string;
    subtotal: string;
    deliveryCharge: string;
    discount: string;
    totalPayable: string;
    placeOrder: string;
    trackOrderTitle: string;
    signInGoogle: string;
    signOut: string;
    e2eeProtected: string;
  }
> = {
  en: {
    brandTagline: 'Wear Your Identity.',
    navHome: 'Home',
    navShop: 'Shop',
    navCustom: 'Custom Print',
    navTrack: 'Track Order',
    navAccount: 'My Account',
    navAdmin: 'Admin',
    heroHeadline: 'Wear Your Identity.',
    heroSub: 'Quality streetwear and custom-printed clothes made in Hetauda, Nepal. Delivered all across Nepal.',
    shopNow: 'Shop Clothes',
    customPrintingCta: 'Custom Print',
    searchPlaceholder: 'Search t-shirts, hoodies, jerseys...',
    featuredProducts: 'Featured Clothes',
    newArrivals: 'New In',
    bestSellers: 'Popular Picks',
    shopByCategory: 'Browse by Type',
    customSectionTitle: 'Print Your Own Design',
    customSectionSub: 'Upload your photo or logo for T-shirts, hoodies, and team jerseys. We send you a clear price quote before you pay.',
    whyChooseTitle: 'Why Shop With AVITRO',
    reviewsTitle: 'What Customers Say',
    newsletterTitle: 'Get New Drop Updates',
    newsletterSub: 'Enter your email to hear about new clothes, restocks, and special offers.',
    subscribe: 'Join',
    addToCart: 'Add to Cart',
    outOfStock: 'Out of Stock',
    sizeGuide: 'Size Chart',
    cartTitle: 'Your Cart',
    checkout: 'Go to Checkout',
    subtotal: 'Items Total',
    deliveryCharge: 'Delivery Fee',
    discount: 'Discount',
    totalPayable: 'Total to Pay',
    placeOrder: 'Confirm Order',
    trackOrderTitle: 'Track Your Order',
    signInGoogle: 'Sign In',
    signOut: 'Sign Out',
    e2eeProtected: 'Private & Safe',
  },
  ne: {
    brandTagline: 'आफ्नो पहिचान पहिरनुहोस्।',
    navHome: 'गृहपृष्ठ',
    navShop: 'पसल',
    navCustom: 'कस्टम प्रिन्ट',
    navTrack: 'अर्डर हेर्नुहोस्',
    navAccount: 'मेरो खाता',
    navAdmin: 'एडमिन',
    heroHeadline: 'आफ्नो पहिचान पहिरनुहोस्।',
    heroSub: 'हेटौंडा, नेपालमा बनेका उत्कृष्ट कपडा र कस्टम प्रिन्टिङ। नेपालभरि होम डेलिभरी उपलब्ध छ।',
    shopNow: 'कपडा किन्नुहोस्',
    customPrintingCta: 'आफ्नै डिजाइन प्रिन्ट',
    searchPlaceholder: 'टी-शर्ट, हुडी, जर्सी खोज्नुहोस्...',
    featuredProducts: 'विशेष कपडाहरू',
    newArrivals: 'नयाँ कलेक्सन',
    bestSellers: 'धेरै रुचाइएका',
    shopByCategory: 'प्रकार अनुसार हेर्नुहोस्',
    customSectionTitle: 'आफ्नै डिजाइनमा प्रिन्ट गर्नुहोस्',
    customSectionSub: 'टी-शर्ट, हुडी र जर्सीका लागि आफ्नो फोटो वा लोगो पठाउनुहोस्। अर्डर गर्नुअघि नै हामी स्पष्ट मूल्य बताउँछौं।',
    whyChooseTitle: 'AVITRO किन रोज्ने?',
    reviewsTitle: 'ग्राहकको प्रतिक्रिया',
    newsletterTitle: 'नयाँ अपडेट पाउनुहोस्',
    newsletterSub: 'नयाँ कपडा र विशेष अफरहरूको जानकारी पाउन इमेल राख्नुहोस्।',
    subscribe: 'जोडिनुहोस्',
    addToCart: 'कार्टमा राख्नुहोस्',
    outOfStock: 'स्टक सकियो',
    sizeGuide: 'साइज चार्ट',
    cartTitle: 'तपाईंको कार्ट',
    checkout: 'अर्डर पक्का गर्नुहोस्',
    subtotal: 'सामानको जम्मा',
    deliveryCharge: 'डेलिभरी शुल्क',
    discount: 'छुट',
    totalPayable: 'तिर्नुपर्ने जम्मा',
    placeOrder: 'अर्डर पठाउनुहोस्',
    trackOrderTitle: 'अर्डर कहाँ पुग्यो हेर्नुहोस्',
    signInGoogle: 'लग-इन',
    signOut: 'लग-आउट',
    e2eeProtected: 'सुरक्षित र गोप्य',
  },
};

export const DEFAULT_CATEGORIES = [
  { id: 'cat-basic-tshirts', name: 'Basic T-shirts', nameNe: 'बेसिक टी-शर्ट', slug: 'basic-t-shirts', description: 'Everyday combed cotton essentials', sortOrder: 1, active: true },
  { id: 'cat-oversized-tshirts', name: 'Oversized T-shirts', nameNe: 'ओभरसाइज्ड टी-शर्ट', slug: 'oversized-t-shirts', description: 'Drop-shoulder heavyweight streetwear tees', sortOrder: 2, active: true },
  { id: 'cat-hoodies', name: 'Hoodies', nameNe: 'हुडी', slug: 'hoodies', description: 'Heavy fleece structured hoodies', sortOrder: 3, active: true },
  { id: 'cat-jerseys', name: 'Jerseys', nameNe: 'जर्सी', slug: 'jerseys', description: 'Breathable athletic and esports jerseys', sortOrder: 4, active: true },
  { id: 'cat-custom-tshirts', name: 'Custom Printed T-shirts', nameNe: 'कस्टम प्रिन्टेड टी-शर्ट', slug: 'custom-printed-t-shirts', description: 'Made-to-order DTF & screen printed tees', sortOrder: 5, active: true },
  { id: 'cat-custom-hoodies', name: 'Custom Printed Hoodies', nameNe: 'कस्टम प्रिन्टेड हुडी', slug: 'custom-printed-hoodies', description: 'Custom artwork hoodies for creators & teams', sortOrder: 6, active: true },
  { id: 'cat-custom-jerseys', name: 'Custom Jerseys', nameNe: 'कस्टम जर्सी', slug: 'custom-jerseys', description: 'Full team name & number sublimation', sortOrder: 7, active: true },
  { id: 'cat-bulk-corporate', name: 'Bulk / Corporate Orders', nameNe: 'थोक / कर्पोरेट अर्डर', slug: 'bulk-corporate-orders', description: 'Events, college clubs, and company uniforms', sortOrder: 8, active: true },
];
