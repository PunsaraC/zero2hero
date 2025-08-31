// @ts-nocheck
'use client'
import { useState, useEffect } from 'react'
import { Trash2, MapPin, CheckCircle, Clock, ArrowRight, Camera, Upload, Loader, Calendar, Weight, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'react-hot-toast'
import { getWasteCollectionTasks, updateTaskStatus, saveReward, saveCollectedWaste, getUserByEmail } from '@/utils/db/actions'
import { GoogleGenerativeAI } from "@google/generative-ai"

// Make sure to set your Gemini API key in your environment variables
// NEXT_PUBLIC_GEMINI_API_KEY="YOUR_GEMINI_API_KEY_HERE"
const geminiApiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY

type CollectionTask = {
    id: number
    location: string
    wasteType: string
    amount: string
    status: 'pending' | 'in_progress' | 'completed' | 'verified'
    date: string
    collectorId: number | null
}

const ITEMS_PER_PAGE = 5

export default function CollectPage() {
    const [tasks, setTasks] = useState<CollectionTask[]>([])
    const [loading, setLoading] = useState(true)
    const [hoveredWasteType, setHoveredWasteType] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const [user, setUser] = useState<{ id: number; email: string; name: string } | null>(null)

    useEffect(() => {
        const fetchUserAndTasks = async () => {
            setLoading(true)
            try {
                // Fetch user
                const userEmail = localStorage.getItem('userEmail')
                if (userEmail) {
                    const fetchedUser = await getUserByEmail(userEmail)
                    if (fetchedUser) {
                        setUser(fetchedUser)
                    } else {
                        toast.error('User not found. Please log in again.')
                        // Handle redirection to login page if needed
                    }
                } else {
                    toast.error('User not logged in. Please log in.')
                    // Handle redirection to login page if needed
                }

                // Fetch tasks
                const fetchedTasks = await getWasteCollectionTasks()
                setTasks(fetchedTasks as CollectionTask[])
            } catch (error) {
                console.error('Error fetching user and tasks:', error)
                toast.error('Failed to load user data and tasks. Please try again.')
            } finally {
                setLoading(false)
            }
        }

        fetchUserAndTasks()
    }, [])

    const [selectedTask, setSelectedTask] = useState<CollectionTask | null>(null)
    const [verificationImage, setVerificationImage] = useState<string | null>(null)
    const [verificationStatus, setVerificationStatus] = useState<'idle' | 'verifying' | 'success' | 'failure'>('idle')
    const [verificationResult, setVerificationResult] = useState<{
        wasteTypeMatch: boolean;
        quantityMatch: boolean;
        confidence: number;
    } | null>(null)
    const [reward, setReward] = useState<number | null>(null)

    const handleStatusChange = async (taskId: number, newStatus: CollectionTask['status']) => {
        if (!user) {
            toast.error('Please log in to collect waste.')
            return
        }

        try {
            const updatedTask = await updateTaskStatus(taskId, newStatus, user.id)
            if (updatedTask) {
                setTasks(tasks.map(task =>
                    task.id === taskId ? { ...task, status: newStatus, collectorId: user.id } : task
                ))
                toast.success('Task status updated successfully')
            } else {
                toast.error('Failed to update task status. Please try again.')
            }
        } catch (error) {
            console.error('Error updating task status:', error)
            toast.error('Failed to update task status. Please try again.')
        }
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) {
            // Reset verification status and result when a new image is uploaded
            setVerificationStatus('idle');
            setVerificationResult(null);

            const reader = new FileReader()
            reader.onloadend = () => {
                setVerificationImage(reader.result as string)
            }
            reader.readAsDataURL(file)
        }
    }

    const readFileAsBase64 = (dataUrl: string): string => {
        // This removes the "data:image/jpeg;base64," prefix
        return dataUrl.split(',')[1]
    }

    const handleVerify = async () => {
        if (!selectedTask || !verificationImage || !user) {
            toast.error('Missing required information for verification.')
            return
        }
        if (!geminiApiKey) {
            toast.error("Gemini API key is not configured. Check your .env.local file.");
            console.error("Gemini API key is not set. Please check your .env.local file.");
            return;
        }

        setVerificationStatus('verifying')

        try {
            const genAI = new GoogleGenerativeAI(geminiApiKey)
            const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" })

            const base64Data = readFileAsBase64(verificationImage)

            // Determine mimeType from the data URL prefix if possible, or default
            const mimeTypeMatch = verificationImage.match(/^data:(.*?);base64,/);
            const mimeType = mimeTypeMatch ? mimeTypeMatch[1] : 'image/jpeg'; // Default to jpeg if not found

            const imageParts = [
                {
                    inlineData: {
                        data: base64Data,
                        mimeType: mimeType,
                    },
                },
            ]

            // Enhanced prompt to strictly enforce JSON output and prevent markdown wrappers
            const prompt = `You are an expert in waste management and recycling. Analyze this image and provide:
                1. Confirm if the waste type matches the requested type: "${selectedTask.wasteType}" (true/false)
                2. Estimate if the quantity in the image roughly matches the requested quantity: "${selectedTask.amount}" (true/false)
                3. Your confidence level in this assessment (as a number between 0 and 1, where 1 is highest confidence).
                
                Respond with ONLY the JSON object. Do NOT include any markdown code blocks (like \`\`\`json\`\`\`), preambles, or explanations. The response must start directly with '{' and end with '}'. Ensure numeric values are numbers, not strings. Example:
                {"wasteTypeMatch": true, "quantityMatch": true, "confidence": 0.95}`;

            const result = await model.generateContent([prompt, ...imageParts])
            const response = await result.response
            let text = response.text()

            console.log("Raw AI response text:", text); // Log the raw response from Gemini

            // --- ROBUST JSON EXTRACTION AND CLEANING ---
            let jsonString = '';
            try {
                // Step 1: Remove common markdown code blocks and "json" prefix with optional newline
                let cleanedText = text.replace(/```json\n?|```|\n?json\n?/g, '').trim();

                // Step 2: Aggressively remove outer quotes if the entire string is quoted after step 1
                if (cleanedText.startsWith('"') && cleanedText.endsWith('"')) {
                    // This handles cases like `""json\n\n\n\"wasteTypeMatch\": true,\n\"quantityMatch\": true,\n\"confidence\": 1.0\n\n""`
                    // First, remove the very outer quotes
                    cleanedText = cleanedText.substring(1, cleanedText.length - 1);
                    // Then, unescape internal quotes that might be like '\"'
                    cleanedText = cleanedText.replace(/\\"/g, '"');
                    // Also unescape literal '\n' if they exist inside the quoted string
                    cleanedText = cleanedText.replace(/\\n/g, '\n');
                } else {
                    // If not globally quoted, just unescape internal quotes and newlines
                    cleanedText = cleanedText.replace(/\\"/g, '"');
                    cleanedText = cleanedText.replace(/\\n/g, '\n');
                }

                // Step 3: Use regex to find the actual JSON object from the (cleaned) string
                // This targets the first `{` to the last `}`
                const jsonRegex = /\{[\s\S]*?\}/; // Non-greedy match for the JSON object
                const jsonMatch = cleanedText.match(jsonRegex);

                if (jsonMatch && jsonMatch[0]) {
                    jsonString = jsonMatch[0]; // This is the pure JSON string
                    console.log("Extracted JSON string (after aggressive cleaning and regex match):", jsonString);
                } else {
                    // Fallback if regex still fails (highly unlikely with the above cleaning, but for safety)
                    jsonString = cleanedText;
                    console.warn("Could not find a clear JSON object using regex after aggressive cleaning. Attempting to parse aggressively cleaned text directly.", jsonString);
                }

                const parsedResult = JSON.parse(jsonString);

                // Validate the structure of the parsed result
                if (
                    typeof parsedResult.wasteTypeMatch === 'boolean' &&
                    typeof parsedResult.quantityMatch === 'boolean' &&
                    typeof parsedResult.confidence === 'number'
                ) {
                    setVerificationResult({
                        wasteTypeMatch: parsedResult.wasteTypeMatch,
                        quantityMatch: parsedResult.quantityMatch,
                        confidence: parsedResult.confidence
                    });
                    setVerificationStatus('success');

                    // Decision logic for reward based on AI assessment
                    if (parsedResult.wasteTypeMatch && parsedResult.quantityMatch && parsedResult.confidence > 0.7) {
                        await handleStatusChange(selectedTask.id, 'verified');
                        const earnedReward = Math.floor(Math.random() * 50) + 10; // Random reward between 10 and 59

                        await saveReward(user.id, earnedReward);
                        // You need to define `saveCollectedWaste` in your actions if it's not already.
                        // For now, I'm assuming it stores the verification results and task info.
                        await saveCollectedWaste(selectedTask.id, user.id, parsedResult);

                        setReward(earnedReward);
                        toast.success(`Verification successful! You earned ${earnedReward} tokens!`, {
                            duration: 5000,
                            position: 'top-center',
                        });
                    } else {
                        // This toast corresponds to the image error "Verification failed. The collected waste does not match..."
                        toast.error('Verification failed. The collected waste does not match the reported waste or confidence is low.', {
                            duration: 5000,
                            position: 'top-center',
                        });
                        setVerificationStatus('failure'); // Explicitly set status to failure for UI feedback
                    }
                } else {
                    // AI returned JSON but in an unexpected format
                    console.error('AI returned JSON with unexpected structure:', parsedResult);
                    setVerificationStatus('failure');
                    toast.error('AI verification failed: Unexpected data format from AI. Please try again.');
                }
            } catch (parseError) {
                // JSON.parse failed
                console.error('Failed to parse JSON response. The problematic string was:', jsonString, parseError);
                setVerificationStatus('failure');
                toast.error('AI verification failed: Invalid JSON response received. Please try again.');
            }
        } catch (apiError) {
            // Error from Gemini API call itself (e.g., network, API key, model issues)
            console.error('Error verifying waste with AI:', apiError);
            setVerificationStatus('failure');
            toast.error('Error connecting to AI service. Check your network, API key, or console for details.');
        }
    }

    const filteredTasks = tasks.filter(task =>
        task.location.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const pageCount = Math.ceil(filteredTasks.length / ITEMS_PER_PAGE)
    const paginatedTasks = filteredTasks.slice(
        (currentPage - 1) * ITEMS_PER_PAGE,
        currentPage * ITEMS_PER_PAGE
    )

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
            <h1 className="text-3xl font-semibold mb-6 text-gray-800">Waste Collection Tasks</h1>

            <div className="mb-4 flex items-center">
                <Input
                    type="text"
                    placeholder="Search by area..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="mr-2"
                />
                <Button variant="outline" size="icon">
                    <Search className="h-4 w-4" />
                </Button>
            </div>

            {loading ? (
                <div className="flex justify-center items-center h-64">
                    <Loader className="animate-spin h-8 w-8 text-gray-500" />
                </div>
            ) : (
                <>
                    <div className="space-y-4">
                        {paginatedTasks.map(task => (
                            <div key={task.id} className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                                <div className="flex justify-between items-center mb-2">
                                    <h2 className="text-lg font-medium text-gray-800 flex items-center">
                                        <MapPin className="w-5 h-5 mr-2 text-gray-500" />
                                        {task.location}
                                    </h2>
                                    <StatusBadge status={task.status} />
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-sm text-gray-600 mb-3">
                                    <div className="flex items-center relative">
                                        <Trash2 className="w-4 h-4 mr-2 text-gray-500" />
                                        <span
                                            onMouseEnter={() => setHoveredWasteType(task.wasteType)}
                                            onMouseLeave={() => setHoveredWasteType(null)}
                                            className="cursor-pointer"
                                        >
                                            {task.wasteType.length > 8 ? `${task.wasteType.slice(0, 8)}...` : task.wasteType}
                                        </span>
                                        {hoveredWasteType === task.wasteType && (
                                            <div className="absolute left-0 top-full mt-1 p-2 bg-gray-800 text-white text-xs rounded shadow-lg z-10">
                                                {task.wasteType}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex items-center">
                                        <Weight className="w-4 h-4 mr-2 text-gray-500" />
                                        {task.amount}
                                    </div>
                                    <div className="flex items-center">
                                        <Calendar className="w-4 h-4 mr-2 text-gray-500" />
                                        {task.date}
                                    </div>
                                </div>
                                <div className="flex justify-end">
                                    {task.status === 'pending' && (
                                        <Button onClick={() => handleStatusChange(task.id, 'in_progress')} variant="outline" size="sm">
                                            Start Collection
                                        </Button>
                                    )}
                                    {task.status === 'in_progress' && task.collectorId === user?.id && (
                                        <Button onClick={() => setSelectedTask(task)} variant="outline" size="sm">
                                            Complete & Verify
                                        </Button>
                                    )}
                                    {task.status === 'in_progress' && task.collectorId !== user?.id && (
                                        <span className="text-yellow-600 text-sm font-medium">In progress by another collector</span>
                                    )}
                                    {task.status === 'verified' && (
                                        <span className="text-green-600 text-sm font-medium">Reward Earned</span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-4 flex justify-center">
                        <Button
                            onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                            disabled={currentPage === 1}
                            className="mr-2"
                        >
                            Previous
                        </Button>
                        <span className="mx-2 self-center">
                            Page {currentPage} of {pageCount}
                        </span>
                        <Button
                            onClick={() => setCurrentPage(prev => Math.min(prev + 1, pageCount))}
                            disabled={currentPage === pageCount}
                            className="ml-2"
                        >
                            Next
                        </Button>
                    </div>
                </>
            )}

            {selectedTask && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <h3 className="text-xl font-semibold mb-4">Verify Collection for {selectedTask.location}</h3>
                        <p className="mb-4 text-sm text-gray-600">
                            Expected: <span className="font-medium text-gray-800">{selectedTask.wasteType} ({selectedTask.amount})</span>.
                            Upload a photo of the collected waste to verify and earn your reward.
                        </p>
                        <div className="mb-4">
                            <label htmlFor="verification-image" className="block text-sm font-medium text-gray-700 mb-2">
                                Upload Image
                            </label>
                            <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-md">
                                <div className="space-y-1 text-center">
                                    <Upload className="mx-auto h-12 w-12 text-gray-400" />
                                    <div className="flex text-sm text-gray-600">
                                        <label
                                            htmlFor="verification-image"
                                            className="relative cursor-pointer bg-white rounded-md font-medium text-blue-600 hover:text-blue-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-blue-500"
                                        >
                                            <span>Upload a file</span>
                                            <input id="verification-image" name="verification-image" type="file" className="sr-only" onChange={handleImageUpload} accept="image/*" />
                                        </label>
                                    </div>
                                    <p className="text-xs text-gray-500">PNG, JPG, GIF up to 10MB</p>
                                </div>
                            </div>
                        </div>
                        {verificationImage && (
                            <img src={verificationImage} alt="Verification" className="mb-4 rounded-md max-w-full h-auto object-cover max-h-64 mx-auto block" />
                        )}
                        <Button
                            onClick={handleVerify}
                            className="w-full"
                            disabled={!verificationImage || verificationStatus === 'verifying'}
                        >
                            {verificationStatus === 'verifying' ? (
                                <>
                                    <Loader className="animate-spin -ml-1 mr-3 h-5 w-5" />
                                    Verifying...
                                </>
                            ) : 'Verify Collection'}
                        </Button>
                        {verificationStatus === 'success' && verificationResult && (
                            <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-md">
                                <p>Waste Type Match: {verificationResult.wasteTypeMatch ? 'Yes' : 'No'}</p>
                                <p>Quantity Match: {verificationResult.quantityMatch ? 'Yes' : 'No'}</p>
                                <p>Confidence: {(verificationResult.confidence * 100).toFixed(2)}%</p>
                            </div>
                        )}
                        {verificationStatus === 'failure' && (
                            <p className="mt-2 text-red-600 text-center text-sm">Verification failed. Please try again or provide a clearer image.</p>
                        )}
                        <Button onClick={() => setSelectedTask(null)} variant="outline" className="w-full mt-2">
                            Close
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}

function StatusBadge({ status }: { status: CollectionTask['status'] }) {
    const statusConfig = {
        pending: { color: 'bg-yellow-100 text-yellow-800', icon: Clock },
        in_progress: { color: 'bg-blue-100 text-blue-800', icon: Trash2 },
        completed: { color: 'bg-green-100 text-green-800', icon: CheckCircle }, // Assuming 'completed' might be an intermediate state before 'verified'
        verified: { color: 'bg-purple-100 text-purple-800', icon: CheckCircle },
    }

    const { color, icon: Icon } = statusConfig[status]

    return (
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${color} flex items-center`}>
            <Icon className="mr-1 h-3 w-3" />
            {status.replace('_', ' ')}
        </span>
    )
}