export type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrl?: string;
  originalImageUrl?: string;
  isLoading?: boolean;
  error?: string;
  aspectRatioPrompt?: boolean;
};

// FIX: Add missing aspect ratios to support all image generation options.
export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3' | '3:4';

export type ChatSession = {
  id: string;
  title: string;
  messages: Message[];
};
