import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { User, Product, Order } from "./models.js";
import { protect, adminOnly, approvedSeller } from "./middleware.js";
import { quoteDelivery } from "./delivery.js";

dotenv.config();
const app = express();
const PORT = process.env.PORT || 5000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });
app.use(cors({ origin: process.env.CLIENT_URL?.split(",") || true }));
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random()*1e9)}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage, limits: { fileSize: 60 * 1024 * 1024, files: 8 },
  fileFilter: (_, file, cb) => cb(null, /^(image\/|video\/)/.test(file.mimetype))
});
const tokenFor = user => jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const publicUser = user => ({ id: user._id, name: user.name, email: user.email, role: user.role, sellerStatus: user.sellerStatus, whatsapp: user.whatsapp });
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);

app.get("/api/health", (_,res) => res.json({ ok: true, name: "ONE-LINE API" }));

app.post("/api/auth/register", asyncRoute(async (req,res) => {
  const { name, email, password, whatsapp, becomeSeller } = req.body;
  if (!name || !email || !password || password.length < 8) return res.status(400).json({ message: "Name, email and a password of at least 8 characters are required." });
  if (await User.findOne({ email })) return res.status(409).json({ message: "Email is already registered." });
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), whatsapp: whatsapp || "", role: becomeSeller ? "seller" : "customer", sellerStatus: becomeSeller ? "pending" : "none" });
  res.status(201).json({ token: tokenFor(user), user: publicUser(user), message: becomeSeller ? "Seller application submitted for admin approval." : "Account created." });
}));
app.post("/api/auth/login", asyncRoute(async (req,res) => {
  const user = await User.findOne({ email: String(req.body.email || "").toLowerCase() });
  if (!user || !(await bcrypt.compare(req.body.password || "", user.password))) return res.status(401).json({ message: "Email or password is incorrect." });
  res.json({ token: tokenFor(user), user: publicUser(user) });
}));
app.get("/api/auth/me", protect, (req,res) => res.json({ user: publicUser(req.user) }));

app.get("/api/products", asyncRoute(async (req,res) => {
  const filter = { active: true };
  if (req.query.search) filter.$or = [{ title: new RegExp(req.query.search, "i") }, { category: new RegExp(req.query.search, "i") }, { itemNumber: new RegExp(req.query.search, "i") }];
  const products = await Product.find(filter).populate("seller", "name whatsapp").sort({ createdAt: -1 }).limit(100);
  res.json(products);
}));
app.get("/api/products/manage", protect, approvedSeller, asyncRoute(async (req,res) => {
  const filter = req.user.role === "admin" ? {} : { seller: req.user._id };
  const products = await Product.find(filter).populate("seller", "name email").sort({ createdAt: -1 });
  res.json(products);
}));
app.get("/api/products/:id", asyncRoute(async (req,res) => {
  const product = await Product.findById(req.params.id).populate("seller", "name whatsapp");
  if (!product || !product.active) return res.status(404).json({ message: "Product not found." });
  res.json(product);
}));
app.post("/api/products/:id/reviews", protect, asyncRoute(async (req,res) => {
  const rating = Number(req.body.rating);
  const comment = String(req.body.comment || "").trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: "Please select a rating from 1 to 5 stars." });
  if (comment.length > 1000) return res.status(400).json({ message: "Review must be 1000 characters or fewer." });
  const product = await Product.findById(req.params.id);
  if (!product || !product.active) return res.status(404).json({ message: "Product not found." });
  const existing = product.reviews.find(r => String(r.customer) === String(req.user._id));
  if (existing) { existing.rating = rating; existing.comment = comment; existing.customerName = req.user.name; existing.createdAt = new Date(); }
  else product.reviews.push({ customer: req.user._id, customerName: req.user.name, rating, comment });
  await product.save();
  res.status(201).json({ reviews: product.reviews, message: existing ? "Your review was updated." : "Thank you for rating this item." });
}));
app.post("/api/products", protect, approvedSeller, upload.fields([{ name: "images", maxCount: 6 }, { name: "video", maxCount: 1 }]), asyncRoute(async (req,res) => {
  const { title, description, category, itemNumber, price, discountPrice, stock } = req.body;
  if (!title || !itemNumber || Number(price) <= 0) return res.status(400).json({ message: "Title, item number and a valid price are required." });
  const product = await Product.create({
    seller: req.user._id, title, description, category, itemNumber, price: Number(price),
    discountPrice: Number(discountPrice || 0), stock: Number(stock || 0),
    images: (req.files?.images || []).map(f => `/uploads/${f.filename}`),
    video: req.files?.video?.[0] ? `/uploads/${req.files.video[0].filename}` : ""
  });
  res.status(201).json(product);
}));
app.patch("/api/products/:id", protect, approvedSeller, upload.fields([{ name: "images", maxCount: 6 }, { name: "video", maxCount: 1 }]), asyncRoute(async (req,res) => {
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found." });
  if (req.user.role !== "admin" && String(product.seller) !== String(req.user._id)) return res.status(403).json({ message: "You can only edit your own products." });
  const allowed = ["title","description","category","itemNumber","price","discountPrice","stock","active"];
  allowed.forEach(k => { if (req.body[k] !== undefined) product[k] = req.body[k]; });
  if (req.files?.images?.length) product.images = req.files.images.map(f => `/uploads/${f.filename}`);
  if (req.files?.video?.[0]) product.video = `/uploads/${req.files.video[0].filename}`;
  await product.save(); res.json(product);
}));
app.delete("/api/products/:id", protect, approvedSeller, asyncRoute(async (req,res) => {
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found." });
  if (req.user.role !== "admin" && String(product.seller) !== String(req.user._id)) return res.status(403).json({ message: "You can only remove your own products." });
  product.active = false; await product.save(); res.json({ message: "Product removed from the store." });
}));

app.post("/api/delivery/quote", protect, asyncRoute(async (req,res) => {
  const { homeAddress, city } = req.body;
  if (!homeAddress || !city) return res.status(400).json({ message: "Home address and city are required." });
  try { res.json(await quoteDelivery(homeAddress, city)); }
  catch (e) { res.status(422).json({ message: e.message }); }
}));
app.post("/api/orders", protect, asyncRoute(async (req,res) => {
  const { items, paymentMethod, address } = req.body;
  if (!Array.isArray(items) || !items.length || !["cod","online"].includes(paymentMethod)) return res.status(400).json({ message: "Cart items and a valid payment method are required." });
  if (!address?.fullName || !address?.phone || !address?.city || !address?.homeAddress) return res.status(400).json({ message: "Complete delivery details are required." });
  const quote = await quoteDelivery(address.homeAddress, address.city);
  if (!quote.eligible) return res.status(400).json({ message: `Delivery is unavailable beyond ${quote.maxDistanceKm} km. Your estimated distance is ${quote.distanceKm} km.` });
  let subtotal = 0, orderItems = [];
  for (const line of items) {
    const product = await Product.findById(line.productId);
    const qty = Math.max(1, Math.floor(Number(line.quantity || 1)));
    if (!product || !product.active || product.stock < qty) return res.status(400).json({ message: `Item unavailable or insufficient stock: ${product?.title || "unknown item"}` });
    const unitPrice = product.discountPrice > 0 && product.discountPrice < product.price ? product.discountPrice : product.price;
    subtotal += unitPrice * qty;
    orderItems.push({ product: product._id, seller: product.seller, title: product.title, itemNumber: product.itemNumber, quantity: qty, originalPrice: product.price, unitPrice });
    product.stock -= qty; await product.save();
  }
  const order = await Order.create({ customer: req.user._id, items: orderItems, subtotal, deliveryFee: quote.deliveryFee, total: subtotal + quote.deliveryFee, paymentMethod, address, deliveryDistanceKm: quote.distanceKm });
  res.status(201).json({ order, delivery: quote, message: paymentMethod === "online" ? "Order created. Online payment gateway must be configured before collecting payments." : "Cash on delivery order placed." });
}));
app.get("/api/orders/mine", protect, asyncRoute(async (req,res) => {
  const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 });
  res.json(orders);
}));

app.get("/api/admin/sellers", protect, adminOnly, asyncRoute(async (_,res) => {
  res.json(await User.find({ role: "seller" }).select("-password").sort({ createdAt: -1 }));
}));
app.patch("/api/admin/sellers/:id", protect, adminOnly, asyncRoute(async (req,res) => {
  if (!["approved","rejected"].includes(req.body.status)) return res.status(400).json({ message: "Status must be approved or rejected." });
  const user = await User.findByIdAndUpdate(req.params.id, { sellerStatus: req.body.status }, { new: true }).select("-password");
  if (!user) return res.status(404).json({ message: "Seller not found." });
  res.json(publicUser(user));
}));
app.get("/api/admin/orders", protect, adminOnly, asyncRoute(async (_,res) => res.json(await Order.find().populate("customer","name email").sort({createdAt:-1}))));

app.use((err,req,res,next) => {
  console.error(err);
  res.status(err.name === "MulterError" ? 400 : 500).json({ message: err.message || "Server error." });
});

async function start() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) throw new Error("Set MONGODB_URI and JWT_SECRET in backend/.env");
  await mongoose.connect(process.env.MONGODB_URI);
  if (process.env.ADMIN_EMAIL && !(await User.findOne({ email: process.env.ADMIN_EMAIL.toLowerCase() }))) {
    await User.create({ name: process.env.ADMIN_NAME || "ONE-LINE Admin", email: process.env.ADMIN_EMAIL, password: await bcrypt.hash(process.env.ADMIN_PASSWORD || "ChangeThisPassword123!", 12), role: "admin" });
    console.log("Initial admin account created. Change its password immediately.");
  }
  app.listen(PORT, () => console.log(`ONE-LINE API running at http://localhost:${PORT}`));
}
start().catch(err => { console.error(err); process.exit(1); });
