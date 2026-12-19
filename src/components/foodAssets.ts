export const LOGIN_SHOWCASE_IMAGE =
  '/src/assets/images/login_restaurant_showcase_1797663037815.jpg';

export const MENU_HERO_FLATLAY_IMAGE =
  '/src/assets/images/menu_hero_flatlay_1797663037420.jpg';

export interface LoginShowcaseScene {
  id: string;
  image: string;
  alt: string;
  caption: string;
  headline: string;
  subheadline: string;
}

export const LOGIN_SHOWCASE_SCENES: LoginShowcaseScene[] = [
  {
    id: 'dining-room',
    image: LOGIN_SHOWCASE_IMAGE,
    alt: 'Modern restaurant interior with mounted digital menu board',
    caption: 'Live Digital Signage',
    headline: 'Every dining screen, always in sync.',
    subheadline:
      'Publish crisp cloud-hosted menu boards to AWS S3 and push instant updates across every restaurant location.',
  },
  {
    id: 'flatlay',
    image: MENU_HERO_FLATLAY_IMAGE,
    alt: 'Overhead editorial spread of artisan restaurant dishes',
    caption: 'Multi-Venue Control',
    headline: 'Designed for hospitality teams that move fast.',
    subheadline:
      'Track restaurants, versioned menu uploads, QR table codes, and active display subscriptions in one place.',
  },
  {
    id: 'woodfired',
    image: '/src/assets/images/food_woodfired_pizza_1797663039399.jpg',
    alt: 'Artisan wood-fired pizza served fresh',
    caption: 'Instant Menu Publishing',
    headline: 'Update seasonal specials in seconds.',
    subheadline:
      'Upload a new PNG or JPEG board once and let connected customer displays refresh automatically.',
  },
  {
    id: 'signature',
    image: '/src/assets/images/food_signature_burger_1797663038853.jpg',
    alt: 'Gourmet plated burger under warm restaurant lighting',
    caption: 'Always On-Brand',
    headline: 'Make every board look studio-shot.',
    subheadline:
      'High-resolution cloud previews with full version history keep every counter and dining hall spotless.',
  },
];
