import { User } from '@/types/api';

function isAdminLevel(role?: string): boolean {
  return (
    role === 'SUPER_SUPER_ADMIN' ||
    role === 'SUPER_ADMIN' ||
    role === 'ADMIN'
  );
}

export function canViewProfit(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}

export function canManageUsers(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role);
}

export function canManagePurchases(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}

export function canManageCompanies(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}

export function canManageProducts(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}

export function canSeeBuyPrice(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}

export function canManageStockAndDamage(user: User | null): boolean {
  if (!user) return false;
  return isAdminLevel(user.role) || user.role === 'MANAGER';
}
