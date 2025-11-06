import React, { useState, useCallback, ChangeEvent } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import { Spinner, ImagePlaceholder, Button, IconPhoto } from './Shared';

interface Base64File {
  base64: string;
  mimeType: string;
}

const fileToGenerativePart = (file: File): Promise<Base64File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      const [header, base64] = result.split(',');
      const mimeTypeMatch = header.match(/:(.*?);/);

      if (base64 && mimeTypeMatch && mimeTypeMatch[1]) {
        resolve({ base64, mimeType: mimeTypeMatch[1] });
      } else {
        reject(new Error("Failed to parse file data URL."));
      }
    };
    reader.onerror = (error) => reject(error);
  });
};


const ImageEditor: React.FC = () => {
  const [originalImage, setOriginalImage] = useState<File | null>(null);
  const [originalImageDataUrl, setOriginalImageDataUrl] = useState<string | null>(null);
  const [editedImageDataUrl, setEditedImageDataUrl] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setOriginalImage(file);
      setEditedImageDataUrl(null);
      setError(null);
      const reader = new FileReader();
      reader.onloadend = () => {
        setOriginalImageDataUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEditImage = useCallback(async () => {
    if (!originalImage || !prompt) {
      setError("Please upload an image and provide an editing prompt.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setEditedImageDataUrl(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
      const imagePart = await fileToGenerativePart(originalImage);

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              inlineData: {
                data: imagePart.base64,
                mimeType: imagePart.mimeType,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseModalities: [Modality.IMAGE],
        },
      });

      // FIX: More robustly find the image part from the response.
      const imagePartFound = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData);

      if (imagePartFound && imagePartFound.inlineData) {
        const { data, mimeType } = imagePartFound.inlineData;
        setEditedImageDataUrl(`data:${mimeType};base64,${data}`);
      } else {
        throw new Error("No image was generated. The response may have been blocked.");
      }
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "An unknown error occurred.");
    } finally {
      setIsLoading(false);
    }
  }, [originalImage, prompt]);

  return (
    <div className="space-y-8">
      <div className="p-6 bg-gray-800 rounded-lg shadow-lg">
        <h2 className="text-xl font-semibold text-gray-100 mb-4">1. Upload Image & Add Prompt</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col space-y-4">
             <label htmlFor="file-upload" className="block text-sm font-medium text-gray-300">Image to Edit</label>
             <label htmlFor="file-upload" className="relative cursor-pointer bg-gray-700 rounded-md font-medium text-indigo-400 hover:text-indigo-300 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-offset-gray-900 focus-within:ring-indigo-500 p-4 text-center border-2 border-dashed border-gray-600 hover:border-gray-500 transition-colors">
                <div className="flex items-center justify-center space-x-2">
                    <IconPhoto className="h-6 w-6" />
                    <span>{originalImage ? originalImage.name : 'Choose an image'}</span>
                </div>
                <input id="file-upload" name="file-upload" type="file" className="sr-only" accept="image/*" onChange={handleFileChange} />
             </label>
          </div>
          <div className="flex flex-col space-y-4">
            <label htmlFor="prompt" className="block text-sm font-medium text-gray-300">Editing Instruction</label>
            <textarea
              id="prompt"
              rows={3}
              className="block w-full shadow-sm sm:text-sm rounded-md bg-gray-700 border-gray-600 focus:ring-indigo-500 focus:border-indigo-500 text-gray-200"
              placeholder='e.g., "Add a retro filter" or "Make the sky look like a sunset"'
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>
        </div>
         <div className="mt-6 text-center">
            <Button onClick={handleEditImage} disabled={isLoading || !originalImage || !prompt}>
              {isLoading ? 'Editing...' : 'Edit Image'}
            </Button>
          </div>
      </div>

      {error && (
        <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-md" role="alert">
          <strong className="font-bold">Error: </strong>
          <span className="block sm:inline">{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="flex flex-col items-center">
          <h3 className="text-lg font-medium text-gray-300 mb-3">Original Image</h3>
          <div className="w-full aspect-square rounded-lg overflow-hidden bg-gray-800 flex items-center justify-center">
            {originalImageDataUrl ? <img src={originalImageDataUrl} alt="Original" className="object-contain w-full h-full" /> : <ImagePlaceholder text="Upload an image to see it here" />}
          </div>
        </div>
        <div className="flex flex-col items-center">
          <h3 className="text-lg font-medium text-gray-300 mb-3">Edited Image</h3>
          <div className="w-full aspect-square rounded-lg overflow-hidden bg-gray-800 flex items-center justify-center">
            {isLoading ? <Spinner /> : editedImageDataUrl ? <img src={editedImageDataUrl} alt="Edited" className="object-contain w-full h-full" /> : <ImagePlaceholder text="Your edited image will appear here" />}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageEditor;
