// @ts-nocheck
'use client'

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { usePathname } from 'next/navigation'
import { Button } from "@/components/ui/button"
import {
    Menu, Coins, Leaf, Search, Bell, User,
    ChevronDown, LogIn, LogOut, Loader, Info
} from "lucide-react"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Badge } from "@/components/ui/badge"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { toast } from 'react-hot-toast'

// Import shadcn/ui Dialog components
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"


import {
    createUser, getUnreadNotifications, markNotificationAsRead,
    getUserByEmail, getUserBalance
} from "@/utils/db/actions"

interface HeaderProps {
    onMenuClick: () => void;
    totalEarnings: number; // This prop seems unused, consider removing or using it
}

// Type definition for notifications
type Notification = {
    id: number;
    type: string;
    message: string;
    // Add other notification properties if they exist in your DB schema
}

export default function Header({ onMenuClick, totalEarnings }: HeaderProps) {
    // New local authentication states
    const [isLoggedIn, setIsLoggedIn] = useState(false)
    const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null)
    const [currentUserName, setCurrentUserName] = useState<string | null>(null)

    const [loading, setLoading] = useState(true) // Still useful for initial user load
    const pathname = usePathname()
    const [notifications, setNotifications] = useState<Notification[]>([])
    const isMobile = useMediaQuery("(max-width: 768px)")
    const [balance, setBalance] = useState(0)

    // State for controlling the custom login dialog
    const [showLoginDialog, setShowLoginDialog] = useState(false);
    const [loginEmail, setLoginEmail] = useState("");

    // State for controlling the Waste Management Guidelines dialog
    const [showWasteGuideDialog, setShowWasteGuideDialog] = useState(false);


    // Initial check for logged-in user from localStorage
    useEffect(() => {
        const checkUserSession = async () => {
            setLoading(true);
            const storedEmail = localStorage.getItem("userEmail");
            if (storedEmail) {
                setCurrentUserEmail(storedEmail);
                setIsLoggedIn(true);
                try {
                    const user = await getUserByEmail(storedEmail);
                    if (user) {
                        setCurrentUserName(user.name);
                    } else {
                        // User email exists in localStorage but not in DB (or DB error)
                        console.warn("User email found in localStorage but not in DB:", storedEmail);
                        // Optionally clear localStorage if user doesn't exist
                        localStorage.removeItem("userEmail");
                        setIsLoggedIn(false);
                    }
                } catch (error) {
                    console.error("Error fetching user by email on mount:", error);
                    toast.error("Failed to load user session.");
                    setIsLoggedIn(false); // Assume not logged in on error
                }
            }
            setLoading(false);
        };
        checkUserSession();
    }, []);

    // Fetch notifications based on currentUserEmail
    useEffect(() => {
        const fetchNotifications = async () => {
            if (currentUserEmail) {
                const user = await getUserByEmail(currentUserEmail);
                if (user) {
                    const unread = await getUnreadNotifications(user.id);
                    setNotifications(unread);
                }
            } else {
                setNotifications([]); // Clear notifications if not logged in
            }
        }

        fetchNotifications();
        const interval = setInterval(fetchNotifications, 30000); // Fetch every 30 seconds
        return () => clearInterval(interval);
    }, [currentUserEmail]); // Dependency changed from userInfo to currentUserEmail

    // Fetch user balance based on currentUserEmail
    useEffect(() => {
        const fetchBalance = async () => {
            if (currentUserEmail) {
                const user = await getUserByEmail(currentUserEmail);
                if (user) {
                    const b = await getUserBalance(user.id);
                    setBalance(b);
                }
            } else {
                setBalance(0); // Reset balance if not logged in
            }
        }

        fetchBalance();
        // Listen for custom event to update balance from other parts of the app
        const onBalanceUpdate = (event: CustomEvent) => setBalance(event.detail);
        window.addEventListener("balanceUpdated", onBalanceUpdate as EventListener);
        return () => window.removeEventListener("balanceUpdated", onBalanceUpdate as EventListener);
    }, [currentUserEmail]); // Dependency changed from userInfo to currentUserEmail

    // Modified login function to use the dialog state
    const login = useCallback(async () => {
        if (!loginEmail) {
            toast.info("Please enter your email.");
            return;
        }

        setLoading(true);
        try {
            let user = await getUserByEmail(loginEmail);
            if (!user) {
                user = await createUser(loginEmail, `User_${Math.random().toString(36).substring(7)}`);
                toast.success(`Welcome, new user: ${user.name || loginEmail}!`);
            } else {
                toast.success(`Welcome back, ${user.name || loginEmail}!`);
            }

            localStorage.setItem("userEmail", loginEmail);
            setCurrentUserEmail(loginEmail);
            setCurrentUserName(user.name);
            setIsLoggedIn(true);
            setShowLoginDialog(false); // Close the dialog on successful login

        } catch (error: any) { // Explicitly type error for better handling
            console.error("Login failed:", error);
            toast.error(`Login failed: ${error.message || "An unexpected error occurred."}`);
            setIsLoggedIn(false);
            setCurrentUserEmail(null);
            setCurrentUserName(null);
            localStorage.removeItem("userEmail");
        } finally {
            setLoading(false);
        }
    }, [loginEmail]); // Added loginEmail to dependency array

    const logout = useCallback(async () => {
        setLoading(true);
        try {
            localStorage.removeItem("userEmail");
            setCurrentUserEmail(null);
            setCurrentUserName(null);
            setIsLoggedIn(false);
            setNotifications([]); // Clear notifications on logout
            setBalance(0); // Reset balance on logout
            toast.success("You have been logged out.");
        } catch (error: any) { // Explicitly type error for better handling
            console.error("Error during logout:", error);
            toast.error(`Logout failed: ${error.message || "An unexpected error occurred."}`);
        } finally {
            setLoading(false);
        }
    }, []);

    const handleFetchUserInfo = useCallback(async () => {
        if (isLoggedIn && currentUserEmail) {
            toast.info(`Logged in as: ${currentUserName || currentUserEmail}`);
        } else {
            toast.info("Not logged in.");
        }
    }, [isLoggedIn, currentUserEmail, currentUserName]);


    if (loading) {
        return (
            <header className="bg-white border-b border-gray-200 sticky top-0 z-50 flex items-center justify-center h-16">
                <Loader className="animate-spin h-6 w-6 text-green-500 mr-2" />
                <span className="text-gray-700">Loading user session...</span>
            </header>
        );
    }

    return (
        <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
            <div className="flex items-center justify-between px-4 py-2">
                <div className="flex items-center">
                    <Button variant="ghost" size="icon" className="mr-2 md:mr-4" onClick={onMenuClick}>
                        <Menu className="h-6 w-6" />
                    </Button>
                    <Link href="/" className="flex items-center">
                        <Leaf className="h-6 w-6 md:h-8 md:w-8 text-green-500 mr-1 md:mr-2" />
                        <div className="flex flex-col">
                            <span className="font-bold text-base md:text-lg text-gray-800">Zero2Hero</span>
                        </div>
                    </Link>
                </div>

                {!isMobile && (
                    <div className="flex-1 max-w-xl mx-4">
                        <div className="relative">
                            <input
                                type="text"
                                placeholder="Search..."
                                className="w-full px-4 py-2 border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-green-500"
                            />
                            <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                        </div>
                    </div>
                )}

                <div className="flex items-center">
                    {isMobile && (
                        <Button variant="ghost" size="icon" className="mr-2">
                            <Search className="h-5 w-5" />
                        </Button>
                    )}

                    {/* Waste Management Guidelines Button and Dialog */}
                    <Dialog open={showWasteGuideDialog} onOpenChange={setShowWasteGuideDialog}>
                        <DialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="mr-2" aria-label="Waste Management Guidelines">
                                <Info className="h-5 w-5 text-blue-500" /> {/* Using Info icon for guidelines */}
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
                            <DialogHeader>
                                <DialogTitle className="text-2xl font-bold text-green-700">Waste Management Guidelines for Customers (Sri Lanka)</DialogTitle>
                                <DialogDescription className="text-gray-600">
                                    Your guide to responsible waste disposal and contributing to a greener Sri Lanka.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-6 text-gray-800 text-base leading-relaxed">
                                <p className="font-semibold text-lg">
                                    In Sri Lanka, the emphasis is heavily placed on **source segregation** and adhering to the **3Rs (Reduce, Reuse, Recycle)**.
                                </p>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">1. Practice the 3Rs (Reduce, Reuse, Recycle):</h3>
                                    <p className="mb-2">This is the cornerstone of effective waste management.</p>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>
                                            <span className="font-semibold">Reduce:</span>
                                            <ul className="list-disc list-inside ml-4">
                                                <li>Minimize single-use plastics: Opt for reusable water bottles, coffee cups, shopping bags, and lunch containers.</li>
                                                <li>Buy in bulk: This often reduces packaging waste.</li>
                                                <li>Plan your purchases: Avoid overbuying food or other items that might expire or go unused, contributing to waste.</li>
                                                <li>Print less: If you need to print, do so double-sided.</li>
                                                <li>Repair instead of replacing: Fix broken items when possible.</li>
                                            </ul>
                                        </li>
                                        <li>
                                            <span className="font-semibold">Reuse:</span>
                                            <ul className="list-disc list-inside ml-4">
                                                <li>Repurpose containers: Use old jars, bottles, and boxes for storage or other purposes.</li>
                                                <li>Donate unwanted items: Give away clothes, furniture, and electronics that are still in good condition.</li>
                                                <li>Refill ink cartridges: Instead of buying new ones.</li>
                                            </ul>
                                        </li>
                                        <li>
                                            <span className="font-semibold">Recycle:</span>
                                            <ul className="list-disc list-inside ml-4">
                                                <li>Know what's recyclable: Not all plastics or materials are recyclable. Check with your local authority or waste collector for specific guidelines.</li>
                                                <li>Clean recyclables: Rinse food containers to prevent contamination and odors.</li>
                                                <li>Flatten cardboard and plastic bottles: This saves space in your recycling bin.</li>
                                            </ul>
                                        </li>
                                    </ul>
                                </section>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">2. Segregate Your Waste at the Source:</h3>
                                    <p className="mb-2">This is perhaps the most important step for customers. Sri Lankan waste management prioritizes separating waste into different categories at your home or premises. While specific categories and color codes may vary slightly by local authority (Pradeshiya Sabha/Municipal Council), the general categories are:</p>

                                    <h4 className="font-semibold text-lg text-gray-700 mt-4">Biodegradable/Organic Waste (Food Waste, Garden Waste):</h4>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>What it includes: Food scraps (vegetables, fruits, cooked food), garden waste (leaves, grass clippings), and other organic materials.</li>
                                        <li>How to store: Keep in a separate, sealed container (preferably with a lid to prevent pests and odors) or a compost bin.</li>
                                        <li>Recommendation: Composting at home is highly encouraged for this type of waste to produce organic fertilizer for your garden. Many local authorities also collect segregated organic waste for larger-scale composting.</li>
                                    </ul>

                                    <h4 className="font-semibold text-lg text-gray-700 mt-4">Recyclable Waste:</h4>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>What it includes:
                                            <ul className="list-disc list-inside ml-4">
                                                <li>Paper and Cardboard: Newspapers, magazines, office paper, cardboard boxes (flattened).</li>
                                                <li>Plastics: PET bottles (water, soft drinks), HDPE containers (milk, detergent bottles), and other designated recyclable plastics (check for symbols 1-7).</li>
                                                <li>Glass: Bottles, jars (rinsed and free of food residue).</li>
                                                <li>Metals: Tin cans, aluminum foil.</li>
                                            </ul>
                                        </li>
                                        <li>How to store: Keep these items clean and dry, in separate bags or bins dedicated to recyclables.</li>
                                        <li>Important: Avoid mixing with food waste or other contaminants, as this makes recycling difficult or impossible.</li>
                                    </ul>

                                    <h4 className="font-semibold text-lg text-gray-700 mt-4">Non-Recyclable/Inert Waste (General Waste/Residual Waste):</h4>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>What it includes: Items that cannot be recycled or composted, such as certain types of plastic packaging (e.g., polythene bags that are not recycled in your area), styrofoam, ceramics, dirty tissues, etc.</li>
                                        <li>How to store: Place in a separate bag or bin, clearly marked as general waste.</li>
                                    </ul>

                                    <h4 className="font-semibold text-lg text-gray-700 mt-4">Hazardous Waste (Special Care Required):</h4>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>What it includes: Batteries, electronics (e-waste), light bulbs, chemicals, paints, medical waste (e.g., sharps from home medical care).</li>
                                        <li>How to store: **DO NOT** mix with other waste. These require special handling and disposal due to their potential harm to human health and the environment.</li>
                                        <li>Action: Inquire with your local authority or the Central Environmental Authority (CEA) about designated collection points or programs for hazardous waste. Some electronic retailers offer take-back programs for e-waste.</li>
                                    </ul>

                                    <h4 className="font-semibold text-lg text-gray-700 mt-4">Construction and Demolition Waste:</h4>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>What it includes: Bricks, concrete, wood, metal from construction or renovation.</li>
                                        <li>Action: This typically requires separate arrangements for disposal, often involving private contractors or designated sites. Do not mix with household waste.</li>
                                    </ul>
                                </section>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">3. Adhere to Collection Schedules and Methods:</h3>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>Know your local schedule: Local authorities have specific days and times for collecting different types of segregated waste. Be aware of these schedules to ensure your waste is collected.</li>
                                        <li>Use appropriate containers: Use durable bins or bags that are in good condition and can be properly closed to prevent spillage and deter pests.</li>
                                        <li>Place waste correctly: Put out your segregated waste in designated areas for collection as per your local authority's instructions. Do not dump waste on streets, roads, drains, or waterways.</li>
                                    </ul>
                                </section>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">4. Avoid Burning Waste:</h3>
                                    <p>Burning waste in open spaces is harmful to the environment and human health. It releases toxic fumes and contributes to air pollution.</p>
                                </section>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">5. Promote Community Involvement:</h3>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>Encourage your neighbors, family, and friends to follow waste management guidelines.</li>
                                        <li>Participate in community clean-up drives and awareness programs.</li>
                                    </ul>
                                </section>

                                <section>
                                    <h3 className="font-bold text-xl text-green-600 mb-2">6. Stay Informed:</h3>
                                    <ul className="list-disc list-inside space-y-1 ml-4">
                                        <li>Keep up-to-date with guidelines from your local Municipal Council/Pradeshiya Sabha and the Central Environmental Authority (CEA). Waste management policies and practices can evolve.</li>
                                        <li>The Waste Management Authority Western Province (WMA-WP) is a key resource for those in the Western Province.</li>
                                    </ul>
                                </section>

                                <p className="mt-6 font-semibold text-center text-gray-700">
                                    By following these guidelines, you play a vital role in building a cleaner, healthier, and more sustainable Sri Lanka. Your efforts in responsible waste management directly contribute to a better quality of life for everyone.
                                </p>
                            </div>
                            <DialogFooter>
                                <Button onClick={() => setShowWasteGuideDialog(false)}>Close</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="mr-2 relative">
                                <Bell className="h-5 w-5" />
                                {notifications.length > 0 && (
                                    <Badge className="absolute -top-1 -right-1 px-1 min-w-[1.2rem] h-5">
                                        {notifications.length}
                                    </Badge>
                                )}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                            {notifications.length > 0 ? (
                                notifications.map((n) => (
                                    <DropdownMenuItem key={n.id} onClick={() => markNotificationAsRead(n.id).then(() => {
                                        setNotifications((prev) => prev.filter((item) => item.id !== n.id));
                                        toast.success("Notification marked as read.");
                                    })}>
                                        <div className="flex flex-col">
                                            <span className="font-medium">{n.type}</span>
                                            <span className="text-sm text-gray-500">{n.message}</span>
                                        </div>
                                    </DropdownMenuItem>
                                ))
                            ) : (
                                <DropdownMenuItem className="text-gray-500">No new notifications</DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <div className="mr-2 md:mr-4 flex items-center bg-gray-100 rounded-full px-2 md:px-3 py-1">
                        <Coins className="h-4 w-4 md:h-5 md:w-5 mr-1 text-green-500" />
                        <span className="font-semibold text-sm md:text-base text-gray-800">
                            {balance.toFixed(2)}
                        </span>
                    </div>

                    {!isLoggedIn ? (
                        // Replaced direct login call with DialogTrigger
                        <Dialog open={showLoginDialog} onOpenChange={setShowLoginDialog}>
                            <DialogTrigger asChild>
                                <Button className="bg-green-600 hover:bg-green-700 text-white text-sm md:text-base">
                                    Login
                                    <LogIn className="ml-1 md:ml-2 h-4 w-4 md:h-5 md:w-5" />
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-[425px]">
                                <DialogHeader>
                                    <DialogTitle>Log in to your account</DialogTitle>
                                    <DialogDescription>
                                        Enter your email address to continue.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                    <div className="grid grid-cols-4 items-center gap-4">
                                        <Label htmlFor="email" className="text-right">
                                            Email
                                        </Label>
                                        <Input
                                            id="email"
                                            type="email" // Use type="email" for better validation
                                            value={loginEmail}
                                            onChange={(e) => setLoginEmail(e.target.value)}
                                            className="col-span-3"
                                            placeholder="you@example.com"
                                        />
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button variant="outline" onClick={() => setShowLoginDialog(false)}>Cancel</Button>
                                    <Button onClick={login} type="submit">Login</Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    ) : (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="flex items-center">
                                    <User className="h-5 w-5 mr-1" />
                                    <ChevronDown className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={handleFetchUserInfo}>
                                    <div className="flex flex-col">
                                        <span className="font-medium">{currentUserName || currentUserEmail || "User Info"}</span>
                                        {currentUserEmail && <span className="text-xs text-gray-500">{currentUserEmail}</span>}
                                    </div>
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                    <Link href="/settings">Profile</Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem>Settings</DropdownMenuItem>
                                <DropdownMenuItem onClick={logout}>
                                    <LogOut className="mr-2 h-4 w-4" /> Sign Out
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </div>
        </header>
    );
}