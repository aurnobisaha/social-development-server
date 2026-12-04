
import express from "express";
import cors from "cors";
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { jwtVerify, createRemoteJWKSet } from "jose";

const app = express();
const port = 8000;

app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI);

let eventsCollection;
let joinsCollection;

// Better Auth JWT public key
const JWKS = createRemoteJWKSet(
  new URL("http://localhost:3000/api/auth/jwks")
);

// JWT Authentication Middleware
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).send({
        message: "Unauthorized. Token is required",
      });
    }

    const token = authHeader.split(" ")[1];

    const { payload } = await jwtVerify(token, JWKS, {
      issuer: "http://localhost:3000",
      audience: "http://localhost:3000",
    });

    if (!payload.email) {
      return res.status(401).send({
        message: "Invalid token",
      });
    }

    req.user = {
      email: payload.email,
      id: payload.sub,
    };

    next();
  } catch (error) {
    return res.status(401).send({
      message: "Invalid or expired token",
    });
  }
};

// MongoDB Connection
export async function connectToMongoDB() {
  try {
    await client.connect();

    console.log("You successfully connected to MongoDB!");

    const db = client.db("social-development-platform");

    eventsCollection = db.collection("events");
    joinsCollection = db.collection("joinedEvents");

    return client;
  } catch (error) {
    console.error(error);
    throw error;
  }
}

// Home Route
app.get("/", (req, res) => {
  res.send("Hello World from TogetherWeCan!");
});

// Server Health Check API
app.get("/health", async (req, res) => {
  try {
    await client.db("admin").command({ ping: 1 });

    res.status(200).send({
      status: "OK",
      message: "TogetherWeCan server is running",
      database: "Connected",
    });
  } catch (error) {
    res.status(503).send({
      status: "Error",
      message: "Server or database is unavailable",
      database: "Disconnected",
    });
  }
});

// Create Event API
app.post("/events", verifyToken, async (req, res) => {
  try {
    const event = req.body;

    if (
      !event.title ||
      !event.description ||
      !event.type ||
      !event.image ||
      !event.location ||
      !event.date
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

    const newEvent = {
      title: event.title,
      description: event.description,
      type: event.type,
      image: event.image,
      location: event.location,
      date: event.date,
      email: req.user.email,
    };

    const result = await eventsCollection.insertOne(newEvent);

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

// Get All Upcoming Events API (Public)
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

// Get Recent 6 Upcoming Events API (Public)
app.get("/recent-events", async (req, res) => {
  try {
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Dhaka",
    });

    const result = await eventsCollection
      .find({ date: { $gte: today } })
      .sort({ date: 1 })
      .limit(6)
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Failed to load recent events",
    });
  }
});

// Join Event API
app.post("/join-events", verifyToken, async (req, res) => {
  try {
    const { eventId } = req.body;
    const email = req.user.email;

    if (!eventId) {
      return res.status(400).send({
        message: "Event ID is required",
      });
    }

    if (!ObjectId.isValid(eventId)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const event = await eventsCollection.findOne({
      _id: new ObjectId(eventId),
    });

    if (!event) {
      return res.status(404).send({
        message: "Event not found",
      });
    }

    const alreadyJoined = await joinsCollection.findOne({
      eventId: new ObjectId(eventId),
      email,
    });

    if (alreadyJoined) {
      return res.status(409).send({
        message: "You have already joined this event",
      });
    }

    const joinInfo = {
      eventId: new ObjectId(eventId),
      email,
      joinedAt: new Date(),
    };

    const result = await joinsCollection.insertOne(joinInfo);

    res.send({
      message: "Event joined successfully",
      insertedId: result.insertedId,
    });
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Get Joined Events API
app.get("/joined-events", verifyToken, async (req, res) => {
  try {
    const email = req.user.email;

    const joinedEvents = await joinsCollection
      .find({ email })
      .sort({ joinedAt: -1 })
      .toArray();

    const eventIds = joinedEvents.map((item) => item.eventId);

    const events = await eventsCollection
      .find({ _id: { $in: eventIds } })
      .toArray();

    const result = events.map((event) => {
      const joinInfo = joinedEvents.find(
        (item) => item.eventId.toString() === event._id.toString()
      );

      return {
        ...event,
        joinedAt: joinInfo.joinedAt,
      };
    });

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Get My Events API
app.get("/my-events", verifyToken, async (req, res) => {
  try {
    const email = req.user.email;

    const result = await eventsCollection
      .find({ email })
      .sort({ date: 1 })
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Update Event API
app.put("/events/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;

    const {
      title,
      description,
      type,
      image,
      location,
      date,
    } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    if (
      !title ||
      !description ||
      !type ||
      !image ||
      !location ||
      !date
    ) {
      return res.status(400).send({
        message: "All fields are required",
      });
    }

    if (new Date(date) <= new Date()) {
      return res.status(400).send({
        message: "Event date must be in the future",
      });
    }

    const result = await eventsCollection.updateOne(
      {
        _id: new ObjectId(id),
        email: req.user.email,
      },
      {
        $set: {
          title,
          description,
          type,
          image,
          location,
          date,
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: "Event not found or you are not the owner",
      });
    }

    res.send({
      message: "Event updated successfully",
    });
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Delete Event API
app.delete("/events/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const result = await eventsCollection.deleteOne({
      _id: new ObjectId(id),
      email: req.user.email,
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        message: "Event not found or you are not the owner",
      });
    }

    res.send({
      message: "Event deleted successfully",
    });
  } catch (error) {
    res.status(500).send({
      message: "Something went wrong",
    });
  }
});

// Start Server
connectToMongoDB().then(() => {
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
});



