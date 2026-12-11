export const formatDate = (dateString) => {
  if (!dateString) return 'N/A';
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(d);
  } catch (e) {
    return dateString;
  }
};

export const formatCurrency = (amount) => {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
};

export const formatDateTime = (dateString) => {
  if (!dateString) return 'N/A';
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(d);
  } catch (e) {
    return dateString;
  }
};

export const capitalize = (str) => {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
};

const DEFAULT_FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&q=80&w=800';

/**
 * Resolves uploaded image URLs safely across local Vite proxy and split Vercel/Render deployments.
 */
export const resolveAssetUrl = (assetPath, fallback = DEFAULT_FALLBACK_IMAGE) => {
  if (!assetPath || typeof assetPath !== 'string') return fallback;
  const trimmed = assetPath.trim();
  if (!trimmed) return fallback;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  const apiBase = import.meta.env.VITE_API_URL || '';
  if (trimmed.startsWith('/') && apiBase.startsWith('http')) {
    const backendOrigin = apiBase.replace(/\/api\/?$/i, '').replace(/\/$/, '');
    return `${backendOrigin}${trimmed}`;
  }
  return trimmed;
};
