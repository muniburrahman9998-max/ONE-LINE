import jwt from "jsonwebtoken";
import { User } from "./models.js";

export async function protect(req, res, next) {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "Please sign in first." });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select("-password");
    if (!req.user) return res.status(401).json({ message: "Account not found." });
    next();
  } catch { res.status(401).json({ message: "Invalid or expired session." }); }
}
export const adminOnly = (req, res, next) => req.user?.role === "admin"
  ? next() : res.status(403).json({ message: "Admin access required." });
export const approvedSeller = (req, res, next) =>
  req.user?.role === "admin" || (req.user?.role === "seller" && req.user?.sellerStatus === "approved")
    ? next() : res.status(403).json({ message: "Seller approval is required before listing products." });
