import { GoogleGenAI, Modality, GenerateContentResponse } from "@google/genai";

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable is not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const fileToGenerativePart = (base64: string, mimeType: string) => {
    return {
        inlineData: {
            data: base64,
            mimeType,
        },
    };
};

export const generatePromptFromImage = async (
    base64Image: string,
    mimeType: string
): Promise<string> => {
    const model = 'gemini-2.5-flash';
    const imagePart = fileToGenerativePart(base64Image, mimeType);
    const textPart = {
        text: `Describe this image in extreme detail for a photorealistic AI image generation model. Focus on subject, composition, art style (e.g., photograph, painting, 3D render), lighting, colors, textures, and mood. The goal is to create a prompt that can generate a new, highly detailed, and high-quality image inspired by this one.`
    };

    const response: GenerateContentResponse = await ai.models.generateContent({
        model,
        contents: { parts: [imagePart, textPart] },
    });

    return response.text;
};

export const generateImageFromPrompt = async (prompt: string, aspectRatio: string): Promise<string> => {
    const response = await ai.models.generateImages({
        model: 'imagen-4.0-generate-001',
        prompt: prompt,
        config: {
            numberOfImages: 1,
            outputMimeType: 'image/jpeg',
            aspectRatio: aspectRatio as "1:1" | "16:9" | "9:16" | "4:3" | "3:4",
        },
    });

    if (response.generatedImages && response.generatedImages.length > 0) {
        return response.generatedImages[0].image.imageBytes;
    }
    throw new Error("Image generation failed.");
};

export const editImage = async (
    base64Image: string,
    mimeType: string,
    editPrompt: string,
    additionalImage?: { data: string; mimeType: string }
): Promise<string> => {
    const model = 'gemini-2.5-flash-image-preview';
    const baseImagePart = fileToGenerativePart(base64Image, mimeType);
    
    const finalEditPrompt = `Your task is to edit an image based on a user's instruction.
IMPORTANT: You MUST preserve the original image's aspect ratio and dimensions. Do not crop, resize, or alter the canvas size in any way. The output image must be the exact same size as the input image.
Now, apply this edit: ${editPrompt}`;

    const textPart = { text: finalEditPrompt };
    
    const parts = [baseImagePart, textPart];
    if (additionalImage) {
        parts.push(fileToGenerativePart(additionalImage.data, additionalImage.mimeType));
    }

    const response: GenerateContentResponse = await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
            responseModalities: [Modality.IMAGE, Modality.TEXT],
        },
    });
    
    for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
            return part.inlineData.data;
        }
    }

    throw new Error("Image editing failed to return an image.");
};