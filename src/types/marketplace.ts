export type UserRole = 'user' | 'developer' | 'admin';
export type AppStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AppKind = 'app' | 'game';
export type AppPricingType = 'free' | 'paid' | 'token';

export type NotificationKind =
  | 'release'
  | 'update'
  | 'approval'
  | 'rejection'
  | 'account'
  | 'announcement'
  | 'vip_welcome'
  | 'vip_renewal'
  | 'vip_expiry_warning'
  | 'vip_expired'
  | 'vip_upgrade'
  | 'vip_offer'
  | 'vip_early_access'
  | 'vip_suspension'
  | 'vip_payment'
  | 'refund_request'
  | 'refund_resolved'
  | 'payout_update';

export type ReportReason =
  | 'malware'
  | 'broken'
  | 'copyright'
  | 'misleading'
  | 'spam'
  | 'inappropriate'
  | 'other';

export type VipTier = 'silver' | 'gold' | 'platinum';

export type VipMembershipStatus =
  | 'not_member'
  | 'pending_payment'
  | 'payment_verification'
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'renewal_pending'
  | 'cancelled'
  | 'suspended'
  | 'payment_failed';

export type VipProductAccessType =
  | 'standard_only'
  | 'vip_only'
  | 'standard_and_vip'
  | 'vip_early_access'
  | 'vip_discount'
  | 'token_redemption'
  | 'vip_token_exclusive';

export type VipOfferType =
  | 'exclusive_discount'
  | 'flash_deal'
  | 'limited_time'
  | 'bundle'
  | 'early_access'
  | 'free_bonus'
  | 'token_offer'
  | 'seasonal_campaign'
  | 'special_collection'
  | 'upgrade_promo';

export type VipOfferStatus =
  | 'draft'
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'sold_out'
  | 'expired'
  | 'cancelled';

export interface VipPlanDuration {
  months: number;
  price: number;
  enabled: boolean;
  label?: string;
}

export interface VipPlan {
  id: string;
  name: string;
  tier: VipTier;
  description: string;
  currency: string;
  durations: VipPlanDuration[];
  availableCountries: string[];
  productDiscountPct: number;
  maxDiscountUsd: number;
  vipMarketAccess: boolean;
  exclusiveOfferEligible: boolean;
  tokenOfferEligible: boolean;
  earlyAccessHours: number;
  prioritySupport: boolean;
  gracePeriodDays: number;
  autoRenewDefault: boolean;
  benefits: string[];
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VipEligibilitySettings {
  id: string;
  requireVerifiedEmail: boolean;
  requireVerifiedPhone: boolean;
  minAccountAgeDays: number;
  eligibleCountries: string[];
  defaultGracePeriodDays: number;
  reminderScheduleDays: number[];
  autoExpireEnabled: boolean;
  vipSellerCommissionRate: number;
  standardSellerCommissionRate: number;
  sandboxPaymentsEnabled: boolean;
  paymentProviders: string[];
  vipTermsText: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface VipMembership {
  uid: string;
  email: string;
  displayName: string;
  accountType: 'buyer' | 'seller';
  planId: string;
  planName: string;
  tier: VipTier;
  status: VipMembershipStatus;
  durationMonths: number;
  pricePaid: number;
  currency: string;
  autoRenew: boolean;
  activatedAtMs: number;
  expiresAtMs: number;
  graceEndsAtMs: number;
  cancelledAtMs?: number;
  suspendedReason?: string;
  blockedFromVip?: boolean;
  renewalRequestedAtMs?: number;
  sentReminderDays?: number[];
  verificationProof: string;
  lastPaymentId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VipMembershipPayment {
  id: string;
  uid: string;
  userEmail: string;
  planId: string;
  planName: string;
  tier: VipTier;
  durationMonths: number;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  provider: string;
  idempotencyKey: string;
  status: 'pending' | 'verifying' | 'succeeded' | 'failed' | 'refunded';
  transactionRef: string;
  verificationSignature: string;
  failureReason?: string;
  isRenewal?: boolean;
  isUpgrade?: boolean;
  previousTier?: VipTier;
  createdAt?: unknown;
  verifiedAt?: unknown;
}

export interface VipMembershipEvent {
  id: string;
  uid: string;
  eventType:
    | 'purchased'
    | 'activated'
    | 'renewed'
    | 'upgraded'
    | 'cancelled'
    | 'expired'
    | 'suspended'
    | 'restored'
    | 'payment_failed'
    | 'reminder_sent';
  tier: VipTier;
  status: VipMembershipStatus;
  summary: string;
  actorUid: string;
  createdAt?: unknown;
}

export interface VipOffer {
  id: string;
  title: string;
  description: string;
  offerType: VipOfferType;
  status: VipOfferStatus;
  eligibleTiers: VipTier[];
  targetAppIds: string[];
  bundledAppIds: string[];
  discountType: 'percentage' | 'fixed_usd' | 'token_discount' | 'free_bonus';
  discountValue: number;
  tokenCost?: number;
  vipTokenCost?: number;
  startsAt: string;
  endsAt: string;
  maxQuantity: number;
  claimedCount: number;
  perUserLimit: number;
  stackable: boolean;
  badgeLabel?: string;
  collectionTag?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VipCampaign {
  id: string;
  title: string;
  subtitle: string;
  theme: string;
  offerIds: string[];
  featuredAppIds: string[];
  eligibleTiers: VipTier[];
  startsAt: string;
  endsAt: string;
  status: 'draft' | 'scheduled' | 'active' | 'paused' | 'ended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VipOrder {
  id: string;
  uid: string;
  userEmail: string;
  appId: string;
  appTitle: string;
  developerId: string;
  developerOwnerUid: string;
  orderType: 'paid' | 'bundle' | 'free_bonus';
  listPriceUsd: number;
  discountAppliedUsd: number;
  finalPaidUsd: number;
  currency: string;
  vipOfferId?: string;
  vipTierAtPurchase?: VipTier | 'none';
  isVipSellerAtPurchase: boolean;
  platformCommissionRate: number;
  platformFeeUsd: number;
  sellerNetEarningsUsd: number;
  bundledAppIds: string[];
  verificationSignature: string;
  idempotencyKey: string;
  status: 'completed' | 'refunded';
  createdAt?: unknown;
}

export interface VipRedemption {
  id: string;
  uid: string;
  offerId: string;
  offerTitle: string;
  appId: string;
  appTitle: string;
  redemptionType: 'token_offer' | 'free_bonus' | 'offer_claim';
  tokensSpent: number;
  discountUsd: number;
  vipTierAtRedemption?: VipTier | 'none';
  createdAt?: unknown;
}

export interface VipSupportTicket {
  id: string;
  uid: string;
  userEmail: string;
  displayName: string;
  vipTier: VipTier | 'none';
  subject: string;
  category: 'membership' | 'billing' | 'early_access' | 'downloads' | 'seller_vip' | 'other';
  message: string;
  priority: 'priority' | 'standard';
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  isDeveloper: boolean;
  developerId?: string;
  updatedAt?: unknown;
}

export interface UserPrivate {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  role: UserRole;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  country?: string;
  phone?: string;
  phoneNumber?: string;
  status?: 'active' | 'suspended';
  suspended?: boolean;
  autoPayoutEnabled?: boolean;
  vipBlocked?: boolean;
  vipExpiresAt?: number;
  lastActiveAt?: number;
  notifReleases: boolean;
  notifUpdates: boolean;
  notifAnnouncements: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeveloperProfile {
  id: string;
  ownerUid: string;
  studioName: string;
  bio?: string;
  website?: string;
  logoUrl?: string;
  verified: boolean;
  status: 'active' | 'suspended';
  followerCount: number;
  appCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketplaceCategory {
  id: string;
  name: string;
  description?: string;
  order: number;
}

export interface AppEntry {
  id: string;
  title: string;
  packageName: string;
  developerId: string;
  developerName: string;
  developerOwnerUid: string;
  category: string;
  type: AppKind;
  status: AppStatus;
  rejectionReason?: string;
  featured: boolean;
  editorsChoice: boolean;
  trending: boolean;
  shortDescription: string;
  description: string;
  whatsNew?: string;
  features: string[];
  permissions: string[];
  tags: string[];
  iconUrl?: string;
  bannerUrl?: string;
  screenshots: string[];
  currentVersion: string;
  currentVersionCode: number;
  fileSizeBytes: number;
  fileSizeLabel: string;
  minAndroid: string;
  sha256: string;
  apkStorageId: string;
  downloadCount: number;
  ratingAvg: number;
  ratingCount: number;
  licenseConfirmed: boolean;
  pricingType?: AppPricingType;
  priceUsd?: number;
  localPrice?: number;
  localCurrency?: string;
  tokenPrice?: number;
  // VIP product configuration fields
  vipAccessTypes?: VipProductAccessType[];
  vipPriceUsd?: number;
  vipDiscountPct?: number;
  vipTiers?: VipTier[];
  vipTokenPrice?: number;
  earlyAccessStartAt?: string;
  earlyAccessTiers?: VipTier[];
  publicReleaseAt?: string;
  purchaseLimitPerUser?: number;
  vipCollection?: string;
  isVipBundle?: boolean;
  bundledAppIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppVersion {
  id: string;
  appId: string;
  versionName: string;
  versionCode: number;
  changelog: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  minAndroid: string;
  sha256: string;
  apkStorageId: string;
  uploadedBy: string;
  createdAt?: unknown;
}

export interface AppReview {
  appId: string;
  authorUid: string;
  authorName: string;
  rating: number;
  title?: string;
  body: string;
  verifiedDownload: boolean;
  helpfulCount: number;
  status: 'active' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedItem {
  appId: string;
  type: AppKind;
  title: string;
  iconUrl?: string;
  category: string;
  savedAt?: unknown;
}

export interface DownloadRecord {
  id: string;
  appId: string;
  appTitle: string;
  iconUrl?: string;
  versionName: string;
  versionCode: number;
  fileSizeLabel: string;
  sha256: string;
  downloadedAt?: unknown;
}

export interface RecentView {
  appId: string;
  appTitle: string;
  category: string;
  iconUrl?: string;
  viewedAt?: unknown;
}

export interface FollowedDeveloper {
  developerId: string;
  studioName: string;
  followedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  type: NotificationKind;
  title: string;
  message: string;
  linkAppId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ReportItem {
  id: string;
  targetType: 'app' | 'review';
  targetId: string;
  appId?: string;
  appTitle?: string;
  reason: ReportReason;
  details: string;
  reporterUid: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: unknown;
}

export interface AuditLogItem {
  id: string;
  actorUid: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

export interface UserRewardsSummary {
  uid: string;
  tokenBalance: number;
  totalEarned: number;
  totalSpent: number;
  referralCode: string;
  referralCount: number;
  referredByCode?: string;
  claimedAchievements: string[];
  updatedAt?: unknown;
}

export interface UnlockedAppRecord {
  appId: string;
  pricingType: AppPricingType;
  tokenCost?: number;
  source?: 'token' | 'paid' | 'vip_token_offer' | 'vip_bundle' | 'vip_bonus';
  orderId?: string;
  amountPaidUsd?: number;
  vipOfferId?: string;
  unlockedAt?: unknown;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  rewardTokens: number;
  target: number;
  metric: 'signin' | 'downloads' | 'saved' | 'reviews' | 'referrals';
  tier?: 'standard' | 'vip';
}

export type SellerSubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'suspended';

export interface SellerPlan {
  id: string;
  name: string;
  billingMonths: number;
  priceUsd: number;
  currency: string;
  badge?: string;
  description: string;
  features: string[];
  active?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SellerSubscription {
  uid: string;
  email: string;
  displayName: string;
  planId: string;
  planName: string;
  billingMonths: number;
  pricePaid: number;
  currency: string;
  provider?: string;
  status: SellerSubscriptionStatus;
  autoRenew: boolean;
  activatedAtMs: number;
  expiresAtMs: number;
  cancelledAtMs?: number;
  suspendedReason?: string;
  verificationProof: string;
  lastPaymentId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LegalPageKey =
  | 'about'
  | 'privacy'
  | 'terms'
  | 'dmca'
  | 'guidelines'
  | 'faq'
  | 'contact'
  | 'report-issue';

export type ActiveView =
  | 'home'
  | 'apps'
  | 'games'
  | 'categories'
  | 'updates'
  | 'library'
  | 'detail'
  | 'profile'
  | 'developer'
  | 'seller'
  | 'messages'
  | 'vip'
  | 'rewards'
  | 'notifications'
  | 'verify-email'
  | LegalPageKey;

export interface HomeAd {
  id: string;
  title: string;
  description: string;
  badge?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  order: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApkIntegrityMeta {
  storageId: string;
  available: boolean;
  fileSizeBytes: number;
  fileSizeLabel: string;
  sha256: string;
}

export type PayoutMethod = 'mpesa' | 'airtel' | 'bank';
export type PayoutStatus = 'pending' | 'processing' | 'completed' | 'rejected';

export interface SellerPayout {
  id: string;
  sellerUid: string;
  sellerName: string;
  sellerEmail: string;
  amountUsd: number;
  amountTzs: number;
  exchangeRate: number;
  payoutMethod: PayoutMethod;
  phoneNumber?: string;
  accountNumber?: string;
  accountName?: string;
  bankName?: string;
  status: PayoutStatus;
  autoApproved?: boolean;
  rejectionReason?: string;
  transactionRef?: string;
  createdAt: unknown;
  processedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'buyer' | 'seller' | 'admin';
  recipientUid: string;
  recipientName?: string;
  text: string;
  encrypted?: boolean;
  appId?: string;
  appTitle?: string;
  read: boolean;
  createdAt: unknown;
}

export interface ApkExtractedMetadata {
  packageName?: string;
  versionName?: string;
  versionCode?: number;
  minAndroid?: string;
  permissions?: string[];
  source: 'manifest_xml' | 'axml_binary' | 'none';
}

export type RefundRequestStatus = 'pending' | 'approved' | 'rejected';

export interface RefundRequest {
  id: string;
  orderId: string;
  appId: string;
  appTitle: string;
  buyerUid: string;
  buyerEmail: string;
  developerOwnerUid: string;
  amountUsd: number;
  currency: string;
  reason: string;
  details: string;
  orderCreatedAtMs: number;
  status: RefundRequestStatus;
  adminNote?: string;
  createdAt?: unknown;
  resolvedAt?: unknown;
}

