// @ts-nocheck
'use client'
import { useState } from 'react'
import { Upload, CheckCircle, XCircle, Loader } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GoogleGenerativeAI } from "@google/generative-ai"; // Correct import for generative-ai
import { toast } from 'react-hot-toast'; // Assuming you have react-hot-toast installed

// Ensure your Gemini API key is correctly set in your .env.local file
// NEXT_PUBLIC_GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
const geminiApiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY;

export default function VerifyWastePage() {
    const [file, setFile] = useState<File | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const [verificationStatus, setVerificationStatus] = useState<'idle' | 'verifying' | 'success' | 'failure'>('idle')
    const [verificationResult, setVerificationResult] = useState<{
        wasteTypeMatch: boolean;
        quantityMatch: boolean;
        confidence: number;
    } | null>(null)

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const selectedFile = e.target.files[0]
            setFile(selectedFile)
            // Reset verification status and result when a new file is selected
            setVerificationStatus('idle');
            setVerificationResult(null);
            const reader = new FileReader()
            reader.onload = (e) => {
                setPreview(e.target?.result as string)
            }
            reader.readAsDataURL(selectedFile)
        }
    }

    const readFileAsBase64 = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    };

    const handleVerify = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!file) {
            toast.error("Please upload an image first.");
            return;
        }
        if (!geminiApiKey) {
            toast.error("Gemini API key is not configured. Check your .env.local file.");
            console.error("Gemini API key is not set. Please check your .env.local file.");
            return;
        }

        setVerificationStatus('verifying')

        try {
            const genAI = new GoogleGenerativeAI(geminiApiKey);
            const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

            const base64Data = await readFileAsBase64(file);

            const imageParts = [
                {
                    inlineData: {
                        data: base64Data.split(',')[1],
                        mimeType: file.type,
                    },
                },
            ];

            const prompt = `You are an expert in waste collection verification. Analyze the waste in this image.
            Based *only* on the visual evidence in this image, determine:
            1. If the visible waste type matches general expectations for a typical household waste collection (e.g., general recyclables, common trash). (True/False)
            2. If the visible quantity appears to be substantial enough for a collection (e.g., more than negligible, not just a single tiny item). (True/False)
            3. Your overall confidence level in this assessment (as a number between 0 and 1, where 1 is highest confidence).

            Respond STRICTLY in JSON format only, without any additional text, markdown formatting (like code blocks), or explanations. For example:
            {"wasteTypeMatch": true, "quantityMatch": true, "confidence": 0.95}`;

            const result = await model.generateContent([prompt, ...imageParts]);
            const response = await result.response;
            let text = response.text();

            console.log("Raw AI response text:", text); // Log the raw response for debugging

            let jsonString = '';
            try {
                // --- IMPROVED JSON EXTRACTION AND CLEANING ---
                // 1. Remove common markdown code blocks (e.g., ```json\n...\n```)
                let cleanedText = text.replace(/```json\n?|\n?```/g, '').trim();

                // 2. Unescape double backslashes which might come from the AI stringifying JSON
                //    e.g., from '\"' to '"' and '\\n' to '\n' (if not already handled by replace above)
                cleanedText = cleanedText.replace(/\\"/g, '"'); // Unescape quoted quotes
                cleanedText = cleanedText.replace(/\\n/g, '\n'); // Unescape literal \n if they exist and are part of the JSON structure

                // 3. Remove initial "json" prefix if present
                if (cleanedText.startsWith('json\n')) { // Check for "json" followed by newline
                    cleanedText = cleanedText.substring(5);
                } else if (cleanedText.startsWith('json')) { // Check for just "json"
                    cleanedText = cleanedText.substring(4);
                }

                // 4. Remove leading/trailing quotes if the whole output is quoted (e.g., ""{...}"")
                if (cleanedText.startsWith('"') && cleanedText.endsWith('"')) {
                    cleanedText = cleanedText.substring(1, cleanedText.length - 1);
                }

                // 5. Trim whitespace again after all cleaning
                jsonString = cleanedText.trim();

                // Final check to find the actual JSON object using regex, in case there's still preamble/postamble
                const jsonRegex = /\{[\s\S]*?\}/; // Non-greedy match for the first complete JSON object
                const jsonMatch = jsonString.match(jsonRegex);

                if (jsonMatch && jsonMatch[0]) {
                    jsonString = jsonMatch[0]; // This is the pure JSON string
                } else {
                    console.warn("Could not find a clear JSON object using direct regex match after cleaning. Attempting to parse aggressively cleaned text.");
                }

                console.log("Attempting to parse JSON string:", jsonString);
                const parsedResult = JSON.parse(jsonString);
                // --- END IMPROVED JSON EXTRACTION ---

                // Ensure the parsed result matches the expected structure for verificationResult state
                if (typeof parsedResult.wasteTypeMatch === 'boolean' && typeof parsedResult.quantityMatch === 'boolean' && typeof parsedResult.confidence === 'number') {
                    setVerificationResult(parsedResult);
                    // Set status based on the AI's confidence and matches
                    if (parsedResult.wasteTypeMatch && parsedResult.quantityMatch && parsedResult.confidence >= 0.7) { // Example threshold
                        setVerificationStatus('success');
                        toast.success('Waste collection verified successfully!');
                    } else {
                        setVerificationStatus('failure');
                        toast.error('Waste verification inconclusive or failed. Please review the results.');
                    }
                } else {
                    console.error('Invalid verification result structure from AI:', parsedResult);
                    setVerificationStatus('failure');
                    toast.error('AI verification failed: Unexpected data format. Please try again.');
                }
            } catch (error) {
                console.error('Failed to parse JSON response. Problematic string:', text, 'Cleaned string:', jsonString, error);
                setVerificationStatus('failure');
                toast.error('AI verification failed: Invalid JSON response. Please try again.');
            }
        } catch (error) {
            console.error('Error verifying waste with AI:', error);
            setVerificationStatus('failure');
            toast.error('Error connecting to AI service. Check your network or API key.');
        }
    }

    return (
        <div className="p-8 max-w-4xl mx-auto">
            <h1 className="text-3xl font-bold mb-8 text-gray-800">Verify Waste Collection</h1>

            <form onSubmit={handleVerify} className="bg-white p-6 rounded-xl shadow-md mb-8">
                <div className="mb-6">
                    <label htmlFor="waste-image" className="block text-sm font-medium text-gray-700 mb-2">
                        Upload Waste Image
                    </label>
                    <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-md">
                        <div className="space-y-1 text-center">
                            <Upload className="mx-auto h-12 w-12 text-gray-400" />
                            <div className="flex text-sm text-gray-600">
                                <label
                                    htmlFor="waste-image"
                                    className="relative cursor-pointer bg-white rounded-md font-medium text-green-600 hover:text-green-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-green-500"
                                >
                                    <span>Upload a file</span>
                                    <input id="waste-image" name="waste-image" type="file" className="sr-only" onChange={handleFileChange} accept="image/*" />
                                </label>
                                <p className="pl-1">or drag and drop</p>
                            </div>
                            <p className="text-xs text-gray-500">PNG, JPG, GIF up to 10MB</p>
                        </div>
                    </div>
                </div>

                {preview && (
                    <div className="mt-4 mb-6">
                        <img src={preview} alt="Waste preview" className="max-w-full h-auto rounded-lg object-cover max-h-64 mx-auto block" />
                    </div>
                )}

                <Button type="submit" className="w-full bg-green-600 hover:bg-green-700 text-white" disabled={!file || verificationStatus === 'verifying'}>
                    {verificationStatus === 'verifying' ? (
                        <>
                            <Loader className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" />
                            Verifying...
                        </>
                    ) : 'Verify Waste'}
                </Button>
            </form>

            {verificationStatus === 'success' && verificationResult && (
                <div className="bg-green-50 border-l-4 border-green-400 p-4 mb-8">
                    <div className="flex">
                        <div className="flex-shrink-0">
                            <CheckCircle className="h-5 w-5 text-green-400" />
                        </div>
                        <div className="ml-3">
                            <h3 className="text-sm font-medium text-green-800">Verification Successful</h3>
                            <div className="mt-2 text-sm text-green-700">
                                <p>Waste Type Match: {verificationResult.wasteTypeMatch ? 'Yes' : 'No'}</p>
                                <p>Quantity Match: {verificationResult.quantityMatch ? 'Yes' : 'No'}</p>
                                <p>Confidence: {(verificationResult.confidence * 100).toFixed(2)}%</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {verificationStatus === 'failure' && (
                <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-8">
                    <div className="flex">
                        <div className="flex-shrink-0">
                            <XCircle className="h-5 w-5 text-red-400" />
                        </div>
                        <div className="ml-3">
                            <h3 className="text-sm font-medium text-red-800">Verification Failed or Inconclusive</h3>
                            <div className="mt-2 text-sm text-red-700">
                                <p>Unable to confidently verify the waste based on the image provided. Please try again with a clearer image or ensure the waste matches expected criteria.</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}