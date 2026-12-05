const mongoose = require('mongoose');

const connectDb = async()=>{
    try {
        await mongoose.connect(process.env.MONGOURL);
        console.log("Database connected")
    } catch (error) {
        console.error("Failed to connect to the database:", error.message)
        process.exit(1)
    }
}


module.exports = connectDb;