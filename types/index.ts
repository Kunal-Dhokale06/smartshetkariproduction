export type CropStatus = 'Growing' | 'Harvested';
export type SyncStatus = 'synced' | 'pending' | 'failed';

export interface Crop {
  id: string;
  name: string;
  sowingDate: string;
  area: string;
  areaUnit?: string;
  season?: string;
  expectedHarvestDate?: string;
  notes?: string;
  plotId?: string | null;
  plotNo?: string | null;
  status: CropStatus;
  iconName: string;
  isDeleted?: boolean;
  deletedAt?: string;
  syncStatus?: SyncStatus;
  syncError?: string;
  clientRequestId?: string;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  category: 'Fertilizer' | 'Seeds' | 'Pesticide' | 'Labor' | 'Irrigation' | 'Other';
  date: string;
  crop?: string;
  cropId?: string;
  plotId?: string | null;
  plotNo?: string | null;
  syncStatus?: SyncStatus;
  syncError?: string;
  clientRequestId?: string;
}

export interface Sale {
  id: string;
  cropName: string;
  cropId?: string;
  plotId?: string | null;
  plotNo?: string | null;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  marketName: string;
  totalAmount: number;
  date: string;
  syncStatus?: SyncStatus;
  syncError?: string;
  clientRequestId?: string;
}

export interface DiaryNote {
  id: string;
  content: string;
  crop: 'Wheat' | 'Cotton' | 'Sugarcane' | 'Tomato' | 'Onion' | 'General' | string;
  cropId?: string;
  plotId?: string | null;
  plotNo?: string | null;
  date: string;
  source: 'voice' | 'text';
  createdAt: number;
  syncStatus?: SyncStatus;
  syncError?: string;
  clientRequestId?: string;
}

export interface WeatherInfo {
  location: string;
  temperature: number;
  condition: string;
  humidity: number;
  rainChance: number;
}

export interface OverviewStats {
  totalExpenses: number;
  expensesChangePercentage: number;
  totalSales: number;
  salesChangePercentage: number;
  activeCropsCount: number;
  estimatedProfit: number;
  profitChangePercentage: number;
}

export interface UserProfile {
  name: string;
  role: string;
  village: string;
  notificationCount: number;
  avatarUrl?: string;
}

export interface AIPromptSuggestion {
  id: string;
  text: string;
}
