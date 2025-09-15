
import React, { useState, useRef, useMemo } from 'react';
import { EditMode } from './types';
import { generatePromptFromImage, generateImageFromPrompt, editImage } from './services/geminiService';
import { UploadIcon, MagicWandIcon, DownloadIcon, RefreshCwIcon, UndoIcon, RedoIcon, PlusIcon, ReplaceIcon, ImageIcon, SparklesIcon, ArrowLeftIcon, TargetIcon } from './components/Icons';

type ImageState = { data: string, mimeType: string };
type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
type Quality = '1k' | '2k';

const toBase64 = (file: File): Promise<ImageState> => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
        const result = reader.result as string;
        resolve({ data: result.split(',')[1], mimeType: file.type });
    };
    reader.onerror = error => reject(error);
});

const Card = ({ children, className = '' }: { children: React.ReactNode, className?: string }) => (
    <div className={`bg-stone-900 border border-stone-800 rounded-lg p-6 shadow-lg ${className}`}>
        {children}
    </div>
);

const App: React.FC = () => {
    const [sourceImage, setSourceImage] = useState<ImageState | null>(null);
    const [generatedImage, setGeneratedImage] = useState<ImageState | null>(null);
    const [additionalImage, setAdditionalImage] = useState<ImageState | null>(null);
    const [clickCoords, setClickCoords] = useState<{ x: number, y: number } | null>(null); // For precise edit

    const [history, setHistory] = useState<ImageState[]>([]);
    const [historyIndex, setHistoryIndex] = useState<number>(-1);

    const [prompt, setPrompt] = useState<string>('');
    const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
    const [quality, setQuality] = useState<Quality>('1k');
    const [editMode, setEditMode] = useState<EditMode | null>(null);
    const [addMode, setAddMode] = useState<'prompt' | 'image' | null>(null);
    const [replaceMode, setReplaceMode] = useState<'prompt' | 'image' | null>(null);

    const [editPrompts, setEditPrompts] = useState({
        [EditMode.ADD]: '',
        [EditMode.REPLACE]: '',
        replaceTo: '',
        [EditMode.BACKGROUND]: '',
        [EditMode.SWAP]: '',
        [EditMode.PRECISE]: ''
    });

    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [loadingMessage, setLoadingMessage] = useState<string>('');
    const [error, setError] = useState<string | null>(null);

    const sourceImageInputRef = useRef<HTMLInputElement>(null);
    const additionalImageInputRef = useRef<HTMLInputElement>(null);
    const imageRef = useRef<HTMLImageElement>(null);

    const updateImageStateAndHistory = (newImageState: ImageState) => {
        setGeneratedImage(newImageState);
        const newHistory = history.slice(0, historyIndex + 1);
        newHistory.push(newImageState);
        setHistory(newHistory);
        setHistoryIndex(newHistory.length - 1);
    };

    const handleSourceImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            try {
                setIsLoading(true);
                setLoadingMessage('Loading image...');
                const imageState = await toBase64(e.target.files[0]);
                setSourceImage(imageState);
                setGeneratedImage(imageState);
                setHistory([imageState]);
                setHistoryIndex(0);
                setError(null);
                setPrompt('');
                setEditMode(null);
            } catch (err) {
                setError('Failed to load image.');
                console.error(err);
            } finally {
                setIsLoading(false);
            }
        }
    };

    const handleAdditionalImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            try {
                setIsLoading(true);
                setLoadingMessage('Loading helper image...');
                const imageState = await toBase64(e.target.files[0]);
                setAdditionalImage(imageState);
                setError(null);
            } catch (err) {
                setError('Failed to load additional image.');
                console.error(err);
            } finally {
                setIsLoading(false);
            }
        }
    };

    const handleGeneratePrompt = async () => {
        if (!sourceImage) { setError('Please upload a source image first.'); return; }
        setIsLoading(true);
        setLoadingMessage('Analyzing image to create prompt...');
        setError(null);
        try {
            const newPrompt = await generatePromptFromImage(sourceImage.data, sourceImage.mimeType);
            setPrompt(newPrompt);
        } catch (err) { setError('Failed to generate prompt from image.'); console.error(err); }
        finally { setIsLoading(false); }
    };

    const handleGenerateImage = async () => {
        if (!prompt) { setError('Please enter a prompt.'); return; }
        setIsLoading(true);
        setLoadingMessage('Generating new image...');
        setError(null);
        try {
            let finalPrompt = prompt;
            if (quality === '2k') {
                finalPrompt = `${prompt}, ultra realistic, HD, 2K resolution, highly detailed, photorealistic`;
            }
            const imageBytes = await generateImageFromPrompt(finalPrompt, aspectRatio);
            updateImageStateAndHistory({ data: imageBytes, mimeType: 'image/jpeg' });
        } catch (err) { setError('Failed to generate image.'); console.error(err); }
        finally { setIsLoading(false); }
    };
    
    const createImageWithMarker = (imageState: ImageState, coords: { x: number; y: number }): Promise<string> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    return reject(new Error('Could not get canvas context'));
                }

                ctx.drawImage(img, 0, 0);

                const markerX = coords.x * img.naturalWidth;
                const markerY = coords.y * img.naturalHeight;
                const markerRadius = Math.max(5, Math.min(img.naturalWidth, img.naturalHeight) * 0.01);

                ctx.beginPath();
                ctx.arc(markerX, markerY, markerRadius, 0, 2 * Math.PI, false);
                ctx.fillStyle = 'rgba(239, 68, 68, 0.8)'; // red-500
                ctx.fill();
                ctx.lineWidth = markerRadius * 0.3;
                ctx.strokeStyle = 'white';
                ctx.stroke();
                
                resolve(canvas.toDataURL('image/png').split(',')[1]);
            };
            img.onerror = reject;
            img.src = `data:${imageState.mimeType};base64,${imageState.data}`;
        });
    };

    const handleEditImage = async () => {
        if (!generatedImage) { setError('Please generate or upload an image to edit.'); return; }
        
        if (editMode === EditMode.PRECISE) {
            if (!clickCoords) { setError('Please click a point on the image.'); return; }
            if (!editPrompts.PRECISE) { setError('Please describe the edit.'); return; }

            setIsLoading(true);
            setLoadingMessage('Applying precise edit...');
            setError(null);
            try {
                const markedImageBase64 = await createImageWithMarker(generatedImage, clickCoords);
                const baseImageForEdit = { data: markedImageBase64, mimeType: 'image/png' };
                const promptForEdit = `At the location marked by the red dot, perform the following edit: "${editPrompts.PRECISE}". IMPORTANT: The final output image must not contain the red dot marker.`;

                const imageBytes = await editImage(baseImageForEdit.data, baseImageForEdit.mimeType, promptForEdit);
                updateImageStateAndHistory({ data: imageBytes, mimeType: 'image/png' });
                setClickCoords(null);
            } catch (err) {
                setError('Failed to edit image. The model might have refused the request due to safety policies. Please try a different edit or image.');
                console.error(err);
            } finally {
                setIsLoading(false);
            }
            return;
        }

        let promptForEdit = '';
        let imageForEdit: ImageState | undefined = undefined;

        switch (editMode) {
            case EditMode.ADD:
                if (addMode === 'prompt') {
                    if (!editPrompts.ADD) { setError('Please describe what to add.'); return; }
                    promptForEdit = `Add the following to the image: ${editPrompts.ADD}`;
                } else if (addMode === 'image') {
                    if (!additionalImage) { setError('Please upload an image of the object to add.'); return; }
                    if (!editPrompts.ADD) { setError('Please describe how to add the object.'); return; }
                    promptForEdit = `Incorporate the object from the second image into the first image. Follow these instructions: ${editPrompts.ADD}`;
                    imageForEdit = additionalImage;
                } else { setError('Please select an "Add" method.'); return; }
                break;
            case EditMode.REPLACE:
                if (replaceMode === 'prompt') {
                    if (!editPrompts.REPLACE || !editPrompts.replaceTo) { setError('Please describe what to replace and what to replace it with.'); return; }
                    promptForEdit = `In the image, find and replace '${editPrompts.REPLACE}' with '${editPrompts.replaceTo}'.`;
                } else if (replaceMode === 'image') {
                    if (!additionalImage) { setError('Please upload an image to replace with.'); return; }
                    if (!editPrompts.REPLACE) { setError('Please describe the object to replace.'); return; }
                    promptForEdit = `In the first image, find and replace the object described as '${editPrompts.REPLACE}' with the object from the second image. ${editPrompts.replaceTo ? `Follow these instructions: ${editPrompts.replaceTo}` : ''}`;
                    imageForEdit = additionalImage;
                } else { setError('Please select a "Replace" method.'); return; }
                break;
            case EditMode.BACKGROUND:
                if (!editPrompts.BACKGROUND) { setError('Please describe the new background.'); return; }
                promptForEdit = `Change the background of the image to: ${editPrompts.BACKGROUND}. Keep the foreground subjects as they are.`;
                break;
            case EditMode.SWAP:
                if (!additionalImage) { setError('Please upload an image with the face to use.'); return; }
                promptForEdit = `You are a professional photo editor. Your task is to perform a face swap. Take the face from the second image provided and seamlessly place it onto the person in the first image. ${editPrompts.SWAP ? `Specifically, target the person described as: '${editPrompts.SWAP}'.` : ''} Maintain lighting, skin tone, and perspective for a realistic result.`;
                imageForEdit = additionalImage;
                break;
            default:
                setError('Please select an edit mode.');
                return;
        }

        setIsLoading(true);
        setLoadingMessage('Applying edits to image...');
        setError(null);
        try {
            const imageBytes = await editImage(generatedImage.data, generatedImage.mimeType, promptForEdit, imageForEdit);
            updateImageStateAndHistory({ data: imageBytes, mimeType: 'image/png' });
        } catch (err) { setError('Failed to edit image. The model might have refused the request due to safety policies. Please try a different edit or image.'); console.error(err); }
        finally { setIsLoading(false); }
    };
    
    const handleUndo = () => {
      if (historyIndex > 0) {
        setHistoryIndex(prev => prev - 1);
        setGeneratedImage(history[historyIndex - 1]);
      }
    };
    
    const handleRedo = () => {
      if (historyIndex < history.length - 1) {
        setHistoryIndex(prev => prev + 1);
        setGeneratedImage(history[historyIndex + 1]);
      }
    };

    const downloadImage = () => {
        if (!generatedImage) return;
        const link = document.createElement('a');
        link.href = `data:${generatedImage.mimeType};base64,${generatedImage.data}`;
        link.download = 'rass-ai-image.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };
    
    const displayedImageSrc = useMemo(() => {
        return generatedImage ? `data:${generatedImage.mimeType};base64,${generatedImage.data}` : null;
    }, [generatedImage]);

    const handleEditPromptChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        const { name, value } = e.target;
        setEditPrompts(prev => ({ ...prev, [name]: value }));
    };
    
    const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (editMode !== EditMode.PRECISE || !imageRef.current) return;

        const img = imageRef.current;
        const rect = img.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        const clientWidth = img.clientWidth;
        const clientHeight = img.clientHeight;

        if (offsetX >= 0 && offsetX <= clientWidth && offsetY >= 0 && offsetY <= clientHeight) {
            setClickCoords({ x: offsetX / clientWidth, y: offsetY / clientHeight });
        }
    };

    const renderEditControls = () => {
        if (!generatedImage) return <p className="text-stone-500 text-center text-sm">Generate or upload an image to start editing.</p>;
        switch (editMode) {
            case EditMode.ADD:
                if (!addMode) {
                    return <div className="grid grid-cols-2 gap-4">
                        <button onClick={() => setAddMode('prompt')} className="bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 px-4 rounded-lg transition-colors text-sm">From Description</button>
                        <button onClick={() => setAddMode('image')} className="bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 px-4 rounded-lg transition-colors text-sm">From Image</button>
                    </div>;
                }
                return (
                    <div className="flex flex-col gap-4">
                        <button onClick={() => setAddMode(null)} className="flex items-center gap-2 text-stone-400 hover:text-white self-start text-sm"><ArrowLeftIcon /> Back</button>
                        <textarea name={EditMode.ADD} value={editPrompts.ADD} onChange={handleEditPromptChange} placeholder={addMode === 'prompt' ? "e.g., a small red bird on the branch" : "e.g., place it on the table"} rows={3} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                        {addMode === 'image' && (
                            <>
                                <button onClick={() => additionalImageInputRef.current?.click()} className="w-full bg-stone-700 hover:bg-stone-600 text-white font-bold py-2 px-4 rounded-lg transition-colors text-sm">Upload Object Image</button>
                                {additionalImage && <p className="text-xs text-green-400 text-center">Object image loaded.</p>}
                            </>
                        )}
                        <button onClick={handleEditImage} disabled={isLoading} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-600 disabled:cursor-not-allowed">Apply Add</button>
                    </div>
                );
            case EditMode.REPLACE:
                if (!replaceMode) {
                    return <div className="grid grid-cols-2 gap-4">
                        <button onClick={() => setReplaceMode('prompt')} className="bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 px-4 rounded-lg transition-colors text-sm">From Description</button>
                        <button onClick={() => setReplaceMode('image')} className="bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 px-4 rounded-lg transition-colors text-sm">From Image</button>
                    </div>;
                }
                return (
                    <div className="flex flex-col gap-4">
                        <button onClick={() => setReplaceMode(null)} className="flex items-center gap-2 text-stone-400 hover:text-white self-start text-sm"><ArrowLeftIcon /> Back</button>
                        <textarea name={EditMode.REPLACE} value={editPrompts.REPLACE} onChange={handleEditPromptChange} placeholder="Object to replace..." rows={2} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                        {replaceMode === 'prompt' && (
                            <textarea name="replaceTo" value={editPrompts.replaceTo} onChange={handleEditPromptChange} placeholder="Replace with..." rows={2} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                        )}
                        {replaceMode === 'image' && (
                            <>
                                <textarea name="replaceTo" value={editPrompts.replaceTo} onChange={handleEditPromptChange} placeholder="Optional: instructions on how to replace..." rows={2} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                                <button onClick={() => additionalImageInputRef.current?.click()} className="w-full bg-stone-700 hover:bg-stone-600 text-white font-bold py-2 px-4 rounded-lg transition-colors text-sm">Upload Replacement Image</button>
                                {additionalImage && <p className="text-xs text-green-400 text-center">Replacement image loaded.</p>}
                            </>
                        )}
                        <button onClick={handleEditImage} disabled={isLoading} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-600 disabled:cursor-not-allowed">Apply Replace</button>
                    </div>
                );
            case EditMode.BACKGROUND:
                return (
                    <div className="flex flex-col gap-4">
                        <textarea name={EditMode.BACKGROUND} value={editPrompts.BACKGROUND} onChange={handleEditPromptChange} placeholder="Describe the new background..." rows={3} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                        <button onClick={handleEditImage} disabled={isLoading} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-600 disabled:cursor-not-allowed">Apply Background</button>
                    </div>
                );
            case EditMode.SWAP:
                return (
                    <div className="flex flex-col gap-4">
                         <input type="text" name={EditMode.SWAP} value={editPrompts.SWAP} onChange={handleEditPromptChange} placeholder="Optional: describe target (e.g. the man on the right)" className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm"/>
                         <button onClick={() => additionalImageInputRef.current?.click()} className="w-full bg-stone-700 hover:bg-stone-600 text-white font-bold py-2 px-4 rounded-lg transition-colors text-sm">Upload Face Image</button>
                         {additionalImage && <p className="text-xs text-green-400 text-center">Face image loaded.</p>}
                         <button onClick={handleEditImage} disabled={isLoading} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-600 disabled:cursor-not-allowed">Apply Face Swap</button>
                    </div>
                );
            case EditMode.PRECISE:
                return (
                    <div className="flex flex-col gap-4">
                        <p className="text-stone-400 text-sm text-center">Click an area on the image to make a precise edit.</p>
                        <textarea
                            name={EditMode.PRECISE}
                            value={editPrompts.PRECISE}
                            onChange={handleEditPromptChange}
                            placeholder={clickCoords ? "e.g., add a hat on the person" : "First click a point on the image"}
                            rows={3}
                            disabled={!clickCoords}
                            className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all text-sm disabled:cursor-not-allowed disabled:bg-stone-800/50"
                        />
                        <button onClick={handleEditImage} disabled={isLoading || !clickCoords || !editPrompts.PRECISE} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-600 disabled:cursor-not-allowed">
                            Apply Precise Edit
                        </button>
                    </div>
                );
            default:
                return null;
        }
    };
    
    const resetEditState = () => {
        setAdditionalImage(null);
        setAddMode(null);
        setReplaceMode(null);
        setEditPrompts({ [EditMode.ADD]: '', [EditMode.REPLACE]: '', replaceTo: '', [EditMode.BACKGROUND]: '', [EditMode.SWAP]: '', [EditMode.PRECISE]: ''});
        setClickCoords(null);
    };
    
    const selectEditMode = (mode: EditMode) => {
        if (editMode === mode) {
            setEditMode(null);
            resetEditState();
        } else {
            setEditMode(mode);
            resetEditState();
        }
    };

    return (
      <div className="bg-stone-950 text-stone-100 min-h-screen font-sans flex flex-col items-center p-4 sm:p-8">
        <header className="text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">Rass AI Image</h1>
          <p className="text-stone-400 mt-2">Create and refine images with the power of Gemini</p>
        </header>

        {error && <div className="bg-red-900 border border-red-700 text-red-200 px-4 py-3 rounded-md relative mb-6 max-w-4xl w-full text-center" role="alert">{error}</div>}

        <main className="grid grid-cols-1 lg:grid-cols-5 gap-8 w-full max-w-7xl mx-auto">
          {/* Controls Column */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <Card>
                <h2 className="text-xl font-semibold mb-4 border-b border-stone-700 pb-2">1. Start with an Image</h2>
                 <div onClick={() => sourceImageInputRef.current?.click()} className="cursor-pointer bg-stone-800 hover:bg-stone-700 border-2 border-dashed border-stone-600 rounded-lg p-8 flex flex-col items-center justify-center text-center transition-colors">
                    <UploadIcon className="w-10 h-10 text-stone-500 mb-2"/>
                    <p className="font-semibold">{sourceImage ? 'Image Loaded' : 'Click to upload'}</p>
                    <p className="text-xs text-stone-400">{sourceImage ? 'Ready for prompt generation' : 'Use an image to inspire a new creation'}</p>
                </div>
            </Card>

            <Card>
              <h2 className="text-xl font-semibold mb-4 border-b border-stone-700 pb-2">2. Create Prompt & Generate</h2>
              <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the image you want to create..." rows={5} className="bg-stone-800 border-stone-700 rounded-md w-full p-2 focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all"/>
              <div className="flex justify-between items-center mt-4 mb-4 gap-2">
                <label className="text-sm font-medium">Quality:</label>
                <div className="flex gap-1">
                  {(['1k', '2k'] as Quality[]).map(q => (
                    <button key={q} onClick={() => setQuality(q)} className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${quality === q ? 'bg-sky-600 text-white' : 'bg-stone-700 hover:bg-stone-600'}`}>{q === '1k' ? 'Standard (1K)' : 'HD (2K)'}</button>
                  ))}
                </div>
              </div>
              <div className="flex justify-between items-center mb-4 gap-2">
                <label className="text-sm font-medium">Aspect Ratio:</label>
                <div className="flex gap-1">
                  {(['1:1', '16:9', '9:16', '4:3', '3:4'] as AspectRatio[]).map(ratio => (
                    <button key={ratio} onClick={() => setAspectRatio(ratio)} className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${aspectRatio === ratio ? 'bg-sky-600 text-white' : 'bg-stone-700 hover:bg-stone-600'}`}>{ratio}</button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={handleGeneratePrompt} disabled={isLoading || !sourceImage} className="bg-stone-700 hover:bg-stone-600 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-800 disabled:text-stone-500 disabled:cursor-not-allowed flex items-center justify-center gap-2"><MagicWandIcon /> From Image</button>
                <button onClick={handleGenerateImage} disabled={isLoading || !prompt} className="bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:bg-stone-800 disabled:text-stone-500 disabled:cursor-not-allowed flex items-center justify-center gap-2"><RefreshCwIcon /> Generate</button>
              </div>
            </Card>
            
            <Card>
                <h2 className="text-xl font-semibold mb-4 border-b border-stone-700 pb-2">3. Edit Image</h2>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
                    <button onClick={() => selectEditMode(EditMode.ADD)} className={`p-2 rounded-lg flex flex-col items-center gap-1 transition-colors text-xs ${editMode === EditMode.ADD ? 'bg-sky-600' : 'bg-stone-800 hover:bg-stone-700'}`}><PlusIcon/> Add</button>
                    <button onClick={() => selectEditMode(EditMode.REPLACE)} className={`p-2 rounded-lg flex flex-col items-center gap-1 transition-colors text-xs ${editMode === EditMode.REPLACE ? 'bg-sky-600' : 'bg-stone-800 hover:bg-stone-700'}`}><ReplaceIcon/> Replace</button>
                    <button onClick={() => selectEditMode(EditMode.PRECISE)} className={`p-2 rounded-lg flex flex-col items-center gap-1 transition-colors text-xs ${editMode === EditMode.PRECISE ? 'bg-sky-600' : 'bg-stone-800 hover:bg-stone-700'}`}><TargetIcon/> Precise</button>
                    <button onClick={() => selectEditMode(EditMode.BACKGROUND)} className={`p-2 rounded-lg flex flex-col items-center gap-1 transition-colors text-xs ${editMode === EditMode.BACKGROUND ? 'bg-sky-600' : 'bg-stone-800 hover:bg-stone-700'}`}><ImageIcon/> BG</button>
                    <button onClick={() => selectEditMode(EditMode.SWAP)} className={`p-2 rounded-lg flex flex-col items-center gap-1 transition-colors text-xs ${editMode === EditMode.SWAP ? 'bg-sky-600' : 'bg-stone-800 hover:bg-stone-700'}`}><SparklesIcon/> Face Swap</button>
                </div>
                {editMode && <div className="border-t border-stone-800 pt-4">{renderEditControls()}</div>}
            </Card>
          </div>

          {/* Image Column */}
          <div className="lg:col-span-3">
            <div className="sticky top-8">
              <div 
                className="relative w-full aspect-square bg-stone-900 border border-stone-800 rounded-lg flex items-center justify-center overflow-hidden shadow-2xl"
                onClick={handleImageClick}
                style={{ cursor: editMode === EditMode.PRECISE && generatedImage ? 'crosshair' : 'default' }}
              >
                {isLoading && (
                  <div className="absolute inset-0 bg-black/60 z-20 flex flex-col items-center justify-center">
                    <div className="w-12 h-12 border-4 border-stone-500 border-t-sky-500 rounded-full animate-spin"></div>
                    <p className="mt-4 text-lg font-semibold">{loadingMessage}</p>
                  </div>
                )}
                {displayedImageSrc ? <img ref={imageRef} src={displayedImageSrc} alt="Generated" className="object-contain w-full h-full"/> : <div className="text-stone-500">Your image will appear here</div>}
                
                 {editMode === EditMode.PRECISE && clickCoords && (
                    <div 
                        className="absolute w-4 h-4 rounded-full bg-red-500/80 border-2 border-white pointer-events-none -translate-x-1/2 -translate-y-1/2 z-10"
                        style={{ left: `${clickCoords.x * 100}%`, top: `${clickCoords.y * 100}%` }}
                        aria-hidden="true"
                    ></div>
                )}

                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/50 backdrop-blur-sm border border-white/10 rounded-full p-2 z-10">
                    <button onClick={() => sourceImageInputRef.current?.click()} title="Upload New Image" className="w-10 h-10 flex items-center justify-center bg-stone-700 hover:bg-stone-600 rounded-full transition-colors"><UploadIcon /></button>
                    <button onClick={downloadImage} disabled={!generatedImage} title="Save Image" className="w-10 h-10 flex items-center justify-center bg-stone-700 hover:bg-stone-600 rounded-full transition-colors disabled:bg-stone-800 disabled:text-stone-500 disabled:cursor-not-allowed"><DownloadIcon /></button>
                    <div className="w-px h-6 bg-white/20"></div>
                    <button onClick={handleUndo} disabled={historyIndex <= 0} title="Undo" className="w-10 h-10 flex items-center justify-center bg-stone-700 hover:bg-stone-600 rounded-full transition-colors disabled:bg-stone-800 disabled:text-stone-500 disabled:cursor-not-allowed"><UndoIcon /></button>
                    <button onClick={handleRedo} disabled={historyIndex >= history.length - 1} title="Redo" className="w-10 h-10 flex items-center justify-center bg-stone-700 hover:bg-stone-600 rounded-full transition-colors disabled:bg-stone-800 disabled:text-stone-500 disabled:cursor-not-allowed"><RedoIcon /></button>
                </div>
              </div>
            </div>
          </div>
        </main>

        <input type="file" ref={sourceImageInputRef} onChange={handleSourceImageUpload} style={{ display: 'none' }} accept="image/*" />
        <input type="file" ref={additionalImageInputRef} onChange={handleAdditionalImageUpload} style={{ display: 'none' }} accept="image/*" />
      </div>
    );
};

export default App;
