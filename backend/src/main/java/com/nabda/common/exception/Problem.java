package com.nabda.common.exception;


/** A problem the user can fix. The message is shown in the website. */
public class Problem extends RuntimeException {
    public final int status;

    public Problem(int status, String message) {
        super(message);
        this.status = status;
    }

    public Problem(String message) {
        this(400, message);
    }
}
