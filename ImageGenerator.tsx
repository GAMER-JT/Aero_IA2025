import React, { useState, useCallback } from 'react';
import { GoogleGenAI } from '@google/genai';
import { Spinner, ImagePlaceholder, Button } from './Shared';
import { AspectRatio } from '../types';

const aspectRatios: { value: AspectRatio; label: string }[] = [
    { value: '1:1', label: 'Square' },
    { value: '4:3', label: 'Landscape' },
    { value: '3:4', label: 'Portrait' },
    { value: '16:9', label: 'Widescreen' },
    { value: '9:16', label: 'Tall' },
];

const ImageGenerator: React.FC = () => {
    const [prompt, setPrompt] = useState<string>('');
    const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
    const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const handleGenerateImage = useCallback(async () => {
        if (!prompt) {
            setError("Please provide a prompt to generate an image.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setGeneratedImageUrl(null);

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
            const response = await ai.models.generateImages({
                model: 'imagen-4.0-generate-001',
                prompt: prompt,
                config: {
                    numberOfImages: 1,
                    outputMimeType: 'image/jpeg',
                    aspectRatio: aspectRatio,
                },
            });

            const image = response.generatedImages[0]?.image?.imageBytes;
            if (image) {
                setGeneratedImageUrl(`data:image/jpeg;base64,${image}`);
            } else {
                throw new Error("Image generation failed. The response may have been blocked.");
            }
        } catch (e) {
            console.error(e);
            setError(e instanceof Error ? e.message : "An unknown error occurred during image generation.");
        } finally {
            setIsLoading(false);
        }
    }, [prompt, aspectRatio]);

    return (
        <div className="space-y-8">
            <div className="p-6 bg-gray-800 rounded-lg shadow-lg">
                <h2 className="text-xl font-semibold text-gray-100 mb-4">1. Describe Your Image</h2>
                <div className="space-y-4">
                    <div>
                        <label htmlFor="prompt-gen" className="block text-sm font-medium text-gray-300">Prompt</label>
                        <textarea
                            id="prompt-gen"
                            rows={4}
                            className="mt-1 block w-full shadow-sm sm:text-sm rounded-md bg-gray-700 border-gray-600 focus:ring-indigo-500 focus:border-indigo-500 text-gray-200"
                            placeholder='e.g., "A photorealistic image of an astronaut riding a horse on Mars"'
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-300">Aspect Ratio</label>
                        <fieldset className="mt-2">
                            <legend className="sr-only">Aspect Ratio</legend>
                            <div className="flex flex-wrap gap-3">
                                {aspectRatios.map((ratio) => (
                                    <div key={ratio.value}>
                                        <label
                                            className={`relative flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium uppercase sm:flex-1 cursor-pointer focus:outline-none transition-colors ${aspectRatio === ratio.value ? 'bg-indigo-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                                }`}
                                        >
                                            <input
                                                type="radio"
                                                name="aspect-ratio"
                                                value={ratio.value}
                                                className="sr-only"
                                                checked={aspectRatio === ratio.value}
                                                onChange={() => setAspectRatio(ratio.value)}
                                            />
                                            {ratio.label} ({ratio.value})
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </fieldset>
                    </div>
                </div>
                <div className="mt-6 text-center">
                    <Button onClick={handleGenerateImage} disabled={isLoading || !prompt}>
                        {isLoading ? 'Generating...' : 'Generate Image'}
                    </Button>
                </div>
            </div>

            {error && (
                <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-md" role="alert">
                    <strong className="font-bold">Error: </strong>
                    <span className="block sm:inline">{error}</span>
                </div>
            )}

            <div className="flex flex-col items-center">
                <h3 className="text-lg font-medium text-gray-300 mb-3">Generated Image</h3>
                <div className="w-full max-w-2xl aspect-w-1 aspect-h-1 rounded-lg overflow-hidden bg-gray-800 flex items-center justify-center">
                    {/* Using padding-bottom trick for aspect ratio */}
                    <div className="w-full h-full flex items-center justify-center" style={{ aspectRatio: aspectRatio.replace(':', ' / ') }}>
                        {isLoading ? <Spinner /> : generatedImageUrl ? <img src={generatedImageUrl} alt="Generated" className="object-contain w-full h-full" /> : <ImagePlaceholder text="Your generated image will appear here" />}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ImageGenerator;
