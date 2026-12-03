
import express from "express";
import cors from "cors";
import "dotenv/config";
import { MongoClient } from "mongodb";

const app = express();
const port = 8000;

app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI);
let eventsCollection;

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    const db = client.db("social-development-platform");
    eventsCollection = db.collection("events");

    return client;
  } catch (err) {
    console.dir(err);
  }
}

app.get("/", (req, res) => {
  res.send("Hello World from TogetherWeCan!");
});

app.post("/events", async (req, res) => {
  try {
    const event = req.body;

    if (
      !event.title ||
      !event.description ||
      !event.type ||
      !event.image ||
      !event.location ||
      !event.date ||
      !event.email
    ) {
      return res.status(400).send({
        message: "All fields are required",
      });
    }

    if (new Date(event.date) <= new Date()) {
      return res.status(400).send({
        message: "Event date must be in the future",
      });
    }

    const result = await eventsCollection.insertOne(event);

    res.send({
      message: "Event created successfully",
      insertedId: result.insertedId,
    });
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Get All Upcoming Events API
app.get("/events", async (req, res) => {
  try {
    const today = new Date().toISOString().split("T")[0];

    const result = await eventsCollection
      .find({ date: { $gte: today } })
      .sort({ date: 1 })
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

connectToMongoDB();
