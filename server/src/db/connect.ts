import mongoose from "mongoose";

mongoose.set("sanitizeFilter", true);
mongoose.set("strictQuery", "throw");

/** Connect to MongoDB with retry backoff for container startup races. */
export async function connectDB(uri: string, maxAttempts = 5): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 10000 });
      return;
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      const delayMs = attempt * 1000;
      console.warn(`MongoDB connect attempt ${attempt}/${maxAttempts} failed; retrying in ${delayMs}ms`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/** Disconnect from MongoDB cleanly. */
export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
